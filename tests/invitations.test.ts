import assert from 'node:assert/strict';
import test from 'node:test';
import { invitationLifetimeMs, invitationStatus } from '../src/domain/invitations.ts';
import { createInvitationToken, hashInvitationToken, WebCryptoInvitationTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-invitation-token-security.ts';
import { WebCryptoSessionTokenSecurity } from '../src/adapters/infrastructure/crypto/web-crypto-session-token-security.ts';
import { hashEmailVerificationToken } from '../src/adapters/infrastructure/crypto/web-crypto-verification-token-security.ts';
import { hashPasswordRecoveryToken } from '../src/adapters/infrastructure/crypto/web-crypto-recovery-token-security.ts';
import { InvitationEmailSender } from '../src/adapters/infrastructure/mail/invitation-email-sender.ts';
import { InvitationService, InvitationDeliveryError, type InvitationStore } from '../src/application/invitation-service.ts';
import { InvitationManagementService, type InvitationManagementStore } from '../src/application/invitation-management-service.ts';
import { ResendTransport } from '../src/adapters/infrastructure/mail/resend-transport.ts';
import { authObject } from '../src/adapters/http/validation/json-object.ts';

test('invitation tokens are random, purpose-separated and addressed with normalized email', async () => {
  const token = createInvitationToken();
  assert.notEqual(token, createInvitationToken());
  const hash = await hashInvitationToken(token);
  assert.notEqual(hash, token);
  assert.equal(await hashInvitationToken('a'.repeat(64)), '376dc388eeb63c48f1b33cc6859cf947780b71ece29d29f9d443c4ff99cd4617');
  await assert.rejects(hashInvitationToken('invalid'), RangeError);
  const sessionSecurity = new WebCryptoSessionTokenSecurity();
  for (const other of [sessionSecurity.hash.bind(sessionSecurity), hashEmailVerificationToken, hashPasswordRecoveryToken]) assert.notEqual(hash, await other(token));
  assert.equal(invitationLifetimeMs, 604800000);
});

test('invitation use case authorizes before quotas and invalidates only the failed token', async () => {
  let owner = false;
  let allowed = true;
  let quotaCalls = 0;
  let issuedHash = '';
  let invalidated = '';
  const store: InvitationStore = {
    async isOwner() { return owner; },
    async memberInvitationTarget() { return null; },
    async issueForMember() { return null; },
    async issue(group, actor, email, hash, created, expires) {
      assert.equal(group, 'group'); assert.equal(actor, 'owner'); assert.equal(email, 'alice@example.test');
      assert.equal(created, 1000); assert.equal(expires, 1000 + invitationLifetimeMs);
      issuedHash = hash; return { groupName: 'Friends' };
    },
    async invalidate(hash) { invalidated = hash; },
    async consume() { return false; },
  };
  const service = new InvitationService(store, { async send() { throw new Error('provider details'); } }, {
    async allowInvitation() { quotaCalls++; return allowed; }, async allowInvitationSearch() { return true; },
  }, new WebCryptoInvitationTokenSecurity(), { now: () => 1000 }, { generate: () => 'application-consumption-id' });
  assert.equal(await service.request('owner', 'group', 'Alice@example.test'), 'not-found');
  assert.equal(quotaCalls, 0);
  owner = true; allowed = false;
  assert.equal(await service.request('owner', 'group', 'Alice@example.test'), 'limited');
  assert.equal(issuedHash, '');
  allowed = true;
  await assert.rejects(service.request('owner', 'group', 'Alice@example.test'), InvitationDeliveryError);
  assert.equal(invalidated, issuedHash);
});

test('member invitations authorize source and destination, apply quota and reuse invitation delivery', async () => {
  let target: { email: string } | { kind: 'already-member' } | null = { email: 'member@example.test' };
  let issueResult: Awaited<ReturnType<InvitationStore['issueForMember']>> = { kind: 'issued', email: 'member@example.test', groupName: 'Destination' };
  let quotaCalls = 0; let mailCalls = 0; let invalidateCalls = 0;
  const store: InvitationStore = {
    async isOwner() { return false; },
    async memberInvitationTarget(source, actor, member, destination) {
      assert.deepEqual([source, actor, member, destination], ['source', 'owner', 'member', 'destination']);
      return target;
    },
    async issue() { return null; },
    async issueForMember(source, destination, actor, member) {
      assert.deepEqual([source, destination, actor, member], ['source', 'destination', 'owner', 'member']);
      return issueResult;
    },
    async invalidate() { invalidateCalls++; }, async consume() { return false; },
  };
  const service = new InvitationService(store, { async send(message) {
    mailCalls++; assert.equal(message.email, 'member@example.test'); assert.equal(message.groupName, 'Destination');
  } }, { async allowInvitation(actor, group, email) {
    quotaCalls++; assert.deepEqual([actor, group, email], ['owner', 'destination', 'member@example.test']); return true;
  }, async allowInvitationSearch() { return true;
  } }, new WebCryptoInvitationTokenSecurity(), { now: () => 1000 }, { generate: () => 'unused' });
  assert.equal(await service.inviteMember('owner', 'source', 'owner', 'destination'), 'not-found');
  assert.equal(await service.inviteMember('owner', 'source', 'member', 'destination'), 'sent');
  assert.equal(await service.inviteMember('owner', 'source', 'member', 'destination'), 'sent');
  assert.equal(quotaCalls, 2); assert.equal(mailCalls, 2);
  target = { kind: 'already-member' };
  assert.equal(await service.inviteMember('owner', 'source', 'member', 'destination'), 'already-member');
  assert.equal(quotaCalls, 2);
  target = { email: 'member@example.test' }; issueResult = { kind: 'already-member' };
  assert.equal(await service.inviteMember('owner', 'source', 'member', 'destination'), 'already-member');
  assert.equal(mailCalls, 2);
  issueResult = null;
  assert.equal(await service.inviteMember('owner', 'source', 'member', 'destination'), 'not-found');
  assert.equal(invalidateCalls, 0);
});

test('invitation sender uses distinct text, stored group context and tracking-free transport', async () => {
  const token = createInvitationToken();
  const sender = new InvitationEmailSender(new ResendTransport({ apiKey: 'synthetic-key', fromEmail: 'sender@example.test' }, async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    assert.equal(init?.redirect, 'manual');
    assert.ok(typeof init?.body === 'string');
    assert.ok(init.body.includes('Friends'));
    assert.ok(init.body.includes(token));
    assert.ok(init.body.includes('recipient@example.test'));
    assert.ok(init.body.includes('"html":'));
    const payload = authObject(JSON.parse(init.body));
    assert.equal(typeof payload.html, 'string');
    const html = payload.html;
    assert.equal(typeof payload.text, 'string');
    const link = typeof html === 'string' ? html.match(/href="([^"]+)"/) : null;
    const href = link?.[1];
    assert.ok(href);
    assert.equal(href.includes(token), false);
    assert.match(String(payload.text), /Ir a invitaciones: https:\/\/app\.example\.test\/#invitations/);
    return new Response(null, { status: 202 });
  }), 'https://app.example.test');
  await sender.send({ email: 'recipient@example.test', groupName: 'Friends', token, expiresAtMs: 604800000 });
});

test('invitation administration validates email cursors and derives states at the expiry boundary', () => {
  assert.equal(invitationStatus(false, 1000, 999), 'pending');
  assert.equal(invitationStatus(false, 1000, 1000), 'expired');
  assert.equal(invitationStatus(true, 1000, 2000), 'accepted');
});

test('management service keeps inaccessible and empty results distinct and emits a bounded page', async () => {
  const store: InvitationManagementStore = {
    async isOwner(group, actor) { return group === 'group' && actor === 'owner'; },
    async searchAccountEmails(group, actor, prefix, limit) {
      assert.deepEqual([group, actor, prefix, limit], ['group', 'owner', 'ann', 8]); return ['anna@example.test'];
    },
    async listMemberDestinations(source, actor, memberIds) {
      if (source !== 'group' || actor !== 'owner') return null;
      return memberIds.map(memberAccountId => ({ memberAccountId,
        destinations: memberAccountId === 'joined-everywhere' ? [] : [{ id: 'destination', name: 'Destination' }],
      }));
    },
    async listForOwner(group, actor, limit, after) {
      if (actor !== 'owner') return null;
      if (group === 'empty') return [];
      assert.equal(limit, 2); assert.equal(after, null);
      return [
        { email: 'a@example.test', createdAtMs: 0, expiresAtMs: 1000, accepted: false },
        { email: 'b@example.test', createdAtMs: 0, expiresAtMs: 2000, accepted: false },
      ];
    },
    async revokeForOwner(group, actor, email, now) {
      assert.equal(group, 'group'); assert.equal(email, 'a@example.test'); assert.equal(now, 1000);
      return actor === 'owner';
    },
  };
  let searchQuotaAllowed = true;
  const service = new InvitationManagementService(store, { now: () => 1000 }, {
    async allowInvitation() { return true; }, async allowInvitationSearch() { return searchQuotaAllowed; },
  });
  assert.deepEqual(await service.searchAccounts('owner', 'group', ' Ann '), { kind: 'results', emails: ['anna@example.test'] });
  assert.deepEqual(await service.searchAccounts('other', 'group', 'ann'), { kind: 'not-found' });
  searchQuotaAllowed = false;
  assert.deepEqual(await service.searchAccounts('owner', 'group', 'ann'), { kind: 'limited' });
  searchQuotaAllowed = true;
  assert.deepEqual(await service.searchAccounts('owner', 'group', 'a'), { kind: 'not-found' });
  assert.equal(await service.listMemberDestinations('other', 'group', ['member']), null);
  assert.deepEqual(await service.listMemberDestinations('owner', 'group', ['member', 'joined-everywhere']), [
    { memberAccountId: 'member', destinations: [{ id: 'destination', name: 'Destination' }] },
    { memberAccountId: 'joined-everywhere', destinations: [] },
  ]);
  assert.equal(await service.listMemberDestinations('owner', 'group', []), null);
  assert.equal(await service.list('other', 'group', { limit: 1, cursor: null }), null);
  assert.deepEqual(await service.list('owner', 'empty', { limit: 1, cursor: null }), { invitations: [], nextCursor: null });
  assert.deepEqual(await service.list('owner', 'group', { limit: 1, cursor: null }), {
    invitations: [{ email: 'a@example.test', createdAtMs: 0, expiresAtMs: 1000, status: 'expired' }], nextCursor: 'a@example.test',
  });
  assert.equal(await service.revoke('owner', 'group', ' A@EXAMPLE.TEST '), true);
});
