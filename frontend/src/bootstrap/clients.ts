import { authClientFor } from '../adapters/http/auth-client.ts';
import { groupClientFor } from '../adapters/http/group-client.ts';
import { createHttpClient } from '../adapters/http/http-client.ts';
import { invitationClientFor } from '../adapters/http/invitation-client.ts';
import { eventClientFor } from '../adapters/http/event-client.ts';
import { eventLifecycleClientFor } from '../adapters/http/event-lifecycle-client.ts';
import { recipientClientFor } from '../adapters/http/recipient-client.ts';
import type { BrowserRedirect } from '../application/ports/outgoing/browser-redirect.ts';
import type { ApplicationClients } from '../application/ports/outgoing/application-clients.ts';
import { WindowRedirectAdapter } from '../adapters/browser/window-redirect.ts';

export type ClientSet = ApplicationClients;
export function createClients(send: typeof fetch = fetch.bind(globalThis), redirect: BrowserRedirect = new WindowRedirectAdapter()) {
  const http = createHttpClient(send);
  return { auth: authClientFor(http, redirect), groups: groupClientFor(http), invitations: invitationClientFor(http), events: eventClientFor(http), lifecycle: eventLifecycleClientFor(http), recipients: recipientClientFor(http) };
}
