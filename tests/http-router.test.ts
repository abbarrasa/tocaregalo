import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveHttpRoute } from '../src/adapters/http/router.ts';

test('HTTP router preserves route precedence for overlapping event and group paths', () => {
  const cases = [
    ['/api/events/e1/recipient', 'recipient'],
    ['/api/events/e1/draw', 'event-lifecycle'],
    ['/api/events/e1/close', 'event-lifecycle'],
    ['/api/events/e1', 'events'],
    ['/api/groups/g1/members', 'members'],
    ['/api/groups/g1/members/m1', 'members'],
    ['/api/groups/g1/invitations', 'invitations'],
    ['/api/groups/g1/invitation-destinations', 'invitations'],
    ['/api/groups/g1/invitation-suggestions', 'invitations'],
    ['/api/groups/g1/events', 'events'],
    ['/api/groups/g1', 'groups'],
  ] as const;
  for (const [path, expected] of cases) {
    assert.equal(resolveHttpRoute(new Request(`https://example.test${path}`)), expected, path);
  }
});

test('HTTP router preserves exact endpoint selection and session fallback', () => {
  const cases = [
    ['/health', 'health', 'GET'],
    ['/health', 'session', 'POST'],
    ['/api/auth/google/start', 'social-auth', 'GET'],
    ['/api/invitations/accept', 'invitations', 'POST'],
    ['/api/invitations/member', 'invitations', 'POST'],
    ['/api/password-recovery/confirm', 'password-recovery', 'POST'],
    ['/api/email-verification/request', 'email-verification', 'POST'],
    ['/api/register', 'authentication', 'POST'],
    ['/api/contact', 'contact', 'POST'],
    ['/api/me/profile', 'profile', 'PATCH'],
    ['/api/me', 'session', 'GET'],
    ['/unknown', 'session', 'GET'],
  ] as const;
  for (const [path, expected, method] of cases) {
    assert.equal(resolveHttpRoute(new Request(`https://example.test${path}`, { method })), expected, `${method} ${path}`);
  }
});
