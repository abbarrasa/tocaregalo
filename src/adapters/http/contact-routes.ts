import type { ContactActions } from '../../application/ports/incoming/contact.ts';
import { ContactDeliveryError } from '../../application/errors/contact-errors.ts';
import { applicationOrigin, hasTrustedOrigin } from './security/application-origin.ts';
import { AuthBodyError, readAuthBody } from './validation/auth-body.ts';
import { noStoreJson as json } from './presenters/json-response.ts';

interface ContactDependencies {
  contact: ContactActions;
  applicationOrigin: string;
}

export async function handleContactRequest(request: Request, dependencies: ContactDependencies): Promise<Response> {
  if (new URL(request.url).pathname !== '/api/contact') return json({ error: 'Not found' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
  if (!applicationOrigin(dependencies.applicationOrigin)) return json({ error: 'Contact form unavailable' }, 503);
  if (!hasTrustedOrigin(request, dependencies.applicationOrigin)) return json({ error: 'Forbidden' }, 403);
  try {
    const body = await readAuthBody(request);
    const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
    const result = await dependencies.contact.submit(ip, body);
    if (result === 'limited') return json({ error: 'Too many attempts' }, 429, { 'Retry-After': '900' });
    if (result !== 'sent') return json({ error: 'Invalid contact request', code: 'validation_error', fields: result.invalid }, 400);
    return json({ status: 'accepted' }, 202);
  } catch (error) {
    if (error instanceof AuthBodyError) return json({ error: 'Invalid contact request' }, error.status);
    if (error instanceof ContactDeliveryError) return json({ error: 'Contact delivery unavailable' }, 503);
    throw error;
  }
}
