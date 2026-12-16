import { describe, expect, it } from 'vitest';
import { createClients } from '../src/clients.ts';

const account = { id: 'self', email: 'self@example.test', displayName: 'Self', lastName: null, phone: null, emailVerifiedAtMs: null };
const invitation = { email: 'guest@example.test', createdAtMs: 1, expiresAtMs: 1000, status: 'pending' };
describe('invitation HTTP contract', () => {
  it('loads inviteable destinations for the visible member page without requesting or returning emails', async () => {
    const requests: Array<{ path: string; options: RequestInit }> = [];
    const clients = createClients(async (path, options = {}) => {
      requests.push({ path: String(path), options });
      if (path === '/api/me') return Response.json({ account, csrfToken: 'proof' });
      return Response.json({ members: [{ memberAccountId: 'member/1', destinations: [{ id: 'group', name: 'Friends' }] }] });
    });
    await clients.auth.me();
    expect(await clients.invitations.destinationsForMembers('source group', ['member/1'])).toEqual([
      { memberAccountId: 'member/1', destinations: [{ id: 'group', name: 'Friends' }] },
    ]);
    expect(requests[1].path).toBe('/api/groups/source%20group/invitation-destinations?memberId=member%2F1');
    expect(requests[1].options.method).toBe('GET');
    expect(new Headers(requests[1].options.headers).has('X-CSRF-Token')).toBe(false);
  });
  it('searches registered invitation addresses by prefix without CSRF and validates the bounded response', async () => {
    const requests: Array<{ path: string; options: RequestInit }> = [];
    let response: unknown = { emails: ['abba@example.test'] };
    const clients = createClients(async (path, options = {}) => {
      requests.push({ path: String(path), options }); return Response.json(response);
    });
    expect(await clients.invitations.searchEmails('group /?', 'AbB')).toEqual(['abba@example.test']);
    expect(requests[0].path).toBe('/api/groups/group%20%2F%3F/invitation-suggestions?prefix=AbB');
    expect(requests[0].options.cache).toBe('no-store');
    expect(new Headers(requests[0].options.headers).has('X-CSRF-Token')).toBe(false);
    response = { emails: Array(9).fill('a@example.test') };
    await expect(clients.invitations.searchEmails('g', 'abc')).rejects.toMatchObject({ status: 502 });
    response = { emails: ['not-an-email'] };
    await expect(clients.invitations.searchEmails('g', 'abc')).rejects.toMatchObject({ status: 502 });
  });
  it('shares the authenticated CSRF proof and uses fixed POST/DELETE bodies without identity overrides', async () => {
    const requests: Array<{ path: string; options: RequestInit }> = [];
    const clients = createClients(async (path, options = {}) => {
      requests.push({ path: String(path), options });
      if (path === '/api/me') return Response.json({ account, csrfToken: 'proof' });
      if (options.method === 'GET') return Response.json({ invitations: [invitation], nextCursor: null });
      return new Response(null, { status: options.method === 'POST' && path !== '/api/invitations/accept' ? 202 : 204 });
    });
    await expect(clients.invitations.send('group', invitation.email)).rejects.toMatchObject({ status: 401 });
    await clients.auth.me();
    await clients.invitations.list('group /?', 'a+b@example.test');
    await clients.invitations.send('group /?', invitation.email);
    await clients.invitations.inviteMember('source group', 'member/1', 'destination');
    await clients.invitations.revoke('group /?', invitation.email);
    await clients.invitations.accept('a'.repeat(64));
    expect(requests[1].path).toBe('/api/groups/group%20%2F%3F/invitations?limit=20&cursor=a%2Bb%40example.test');
    expect(new Headers(requests[1].options.headers).has('X-CSRF-Token')).toBe(false);
    expect(requests[2].options.method).toBe('POST'); expect(requests[3].options.method).toBe('POST');
    expect(requests[3].path).toBe('/api/invitations/member');
    expect(requests[3].options.body).toBe(JSON.stringify({ sourceGroupId: 'source group', memberAccountId: 'member/1', destinationGroupId: 'destination' }));
    expect(requests[4].options.method).toBe('DELETE');
    expect(requests[2].options.body).toBe(JSON.stringify({ email: invitation.email }));
    expect(requests[4].options.body).toBe(JSON.stringify({ email: invitation.email }));
    expect(requests[5].path).toBe('/api/invitations/accept');
    expect(requests[5].options.body).toBe(JSON.stringify({ token: 'a'.repeat(64) }));
    for (const request of requests.slice(2)) {
      expect(new Headers(request.options.headers).get('X-CSRF-Token')).toBe('proof');
      expect(request.options.credentials).toBe('same-origin'); expect(request.options.cache).toBe('no-store');
    }
  });
  it('selects only administration fields and rejects invalid status/date/cursor and oversized pages', async () => {
    let value: unknown = { invitations: [{ ...invitation, token_hash: 'private', consumption_id: 'private' }], nextCursor: null };
    const clients = createClients(async () => Response.json(value));
    expect((await clients.invitations.list('g', null)).items).toEqual([invitation]);
    for (value of [
      { invitations: [{ ...invitation, status: 'sent' }], nextCursor: null },
      { invitations: [{ ...invitation, expiresAtMs: 'wrong' }], nextCursor: null },
      { invitations: Array(21).fill(invitation), nextCursor: null },
      { invitations: [], nextCursor: 'impossible' }, { invitations: [invitation], nextCursor: 'same' }, {},
    ]) await expect(clients.invitations.list('g', 'same')).rejects.toMatchObject({ status: 502 });
  });
  it('propagates rate, expired-code and permission errors without provider body disclosure', async () => {
    let status = 429;
    const clients = createClients(async path => path === '/api/me' ? Response.json({ account, csrfToken: 'proof' })
      : Response.json({ error: 'private-provider-detail' }, { status }));
    await clients.auth.me();
    await expect(clients.invitations.send('g', invitation.email)).rejects.toMatchObject({ status: 429 });
    status = 400; await expect(clients.invitations.accept('a'.repeat(64))).rejects.toMatchObject({ status: 400 });
    status = 404; await expect(clients.invitations.revoke('g', invitation.email)).rejects.toMatchObject({ status: 404 });
  });
});
