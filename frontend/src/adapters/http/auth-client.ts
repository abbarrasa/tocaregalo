import { ApplicationError } from '../../application/errors/application-error.ts';
import type { Account, ProfileUpdateInput, ProfileUpdateResult, RegistrationInput } from '../../application/models/account.ts';
import type { AuthClient } from '../../application/ports/outgoing/auth-client.ts';
import type { BrowserRedirect } from '../../application/ports/outgoing/browser-redirect.ts';
import { createHttpClient, isRecord as object, readJson, type HttpClient } from './http-client.ts';
export type { Account, ProfileUpdateInput, ProfileUpdateResult, RegistrationInput } from '../../application/models/account.ts';
export type { AuthClient } from '../../application/ports/outgoing/auth-client.ts';

export function socialLoginPath(provider: 'google'): string {
  if (provider !== 'google') throw new ApplicationError('invalid');
  return `/api/auth/${provider}/start`;
}

function nullableString(value: unknown): value is string | null { return value === null || typeof value === 'string'; }
function account(value: unknown): value is Account {
  return object(value) && typeof value.id === 'string' && typeof value.email === 'string'
    && typeof value.displayName === 'string' && nullableString(value.lastName) && nullableString(value.phone)
    && (value.emailVerifiedAtMs === null || (typeof value.emailVerifiedAtMs === 'number' && Number.isSafeInteger(value.emailVerifiedAtMs)));
}

// Paths are fixed and relative. Neither browser-supplied identities nor remote API URLs are accepted.
// Session cookie is HttpOnly; the CSRF proof stays in this instance's memory only.
export function createAuthClient(send: typeof fetch = fetch.bind(globalThis), redirect: BrowserRedirect): AuthClient {
  return authClientFor(createHttpClient(send), redirect);
}

export function authClientFor(http: HttpClient, redirect: BrowserRedirect): AuthClient {
  async function post(path: string, body: unknown, csrf = false): Promise<void> {
    const response = await http.request(path, body, csrf); await response.body?.cancel();
  }
  return {
    startSocialLogin(provider) {
      redirect.assign(socialLoginPath(provider));
    },
    async me() {
      const value = await readJson(await http.request('/api/me'));
      if (!object(value) || !account(value.account) || typeof value.csrfToken !== 'string' || !value.csrfToken) {
        http.setCsrf(null); throw new ApplicationError('unavailable');
      }
      http.setCsrf(value.csrfToken); return value.account;
    },
    async login(identifier, password) { await post('/api/login', { identifier, password }); },
    async register(input) { await post('/api/register', input); },
    async recover(identifier) { await post('/api/password-recovery/request', { identifier }); },
    async reset(token, newPassword) { await post('/api/password-recovery/confirm', { token, newPassword }); },
    async requestVerification() { await post('/api/email-verification/request', {}, true); },
    async confirmVerification(token) { await post('/api/email-verification/confirm', { token }); },
    async updateProfile(input) {
      const response = await http.request('/api/me/profile', input, true, 'PATCH');
      const value = await readJson(response);
      if (!object(value) || !account(value.account) || typeof value.passwordChanged !== 'boolean') throw new ApplicationError('unavailable');
      return { account: value.account, passwordChanged: value.passwordChanged };
    },
    async logout() { await post('/api/logout', {}, true); http.setCsrf(null); },
  };
}

