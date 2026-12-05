import { ApplicationError, type ApplicationErrorKind } from '../../application/errors/application-error.ts';

function errorKind(status: number): ApplicationErrorKind {
  if (status === 0) return 'network';
  if (status === 400) return 'invalid';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  if (status === 413) return 'too-large';
  if (status === 429) return 'rate-limited';
  return 'unavailable';
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export async function readJson(response: Response): Promise<unknown> {
  try { return await response.json(); } catch { throw new ApplicationError('unavailable'); }
}
export interface HttpClient {
  request(path: string, body?: unknown, csrf?: boolean, method?: 'DELETE' | 'PATCH' | 'POST'): Promise<Response>;
  setCsrf(token: string | null): void;
}

// One transport per application session; all focused clients share its CSRF proof.
export function createHttpClient(send: typeof fetch = fetch.bind(globalThis)): HttpClient {
  let csrfToken: string | null = null;
  let generation = 0;
  return {
    setCsrf(token) { csrfToken = token; generation++; },
    async request(path, body, csrf = false, method) {
      if (csrf && !csrfToken) throw new ApplicationError('unauthorized');
      const requestGeneration = generation;
      const headers = new Headers();
      if (body !== undefined) headers.set('Content-Type', 'application/json');
      if (csrf && csrfToken) headers.set('X-CSRF-Token', csrfToken);
      let response: Response;
      try {
        response = await send(path, { method: method ?? (body === undefined ? 'GET' : 'POST'), headers,
          body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin',
          cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000) });
      } catch { throw new ApplicationError('network'); }
      if (!response.ok) {
        // An old read must not clear the proof established by a newer session read.
        if (response.status === 401 && requestGeneration === generation) { csrfToken = null; generation++; }
        let body: unknown = null;
        try { body = await response.json(); } catch { body = null; }
        const value = isRecord(body) ? body : {};
        const fieldsValue = isRecord(value.fields) ? value.fields : {};
        const fields: Record<string, string> = {};
        for (const [key, text] of Object.entries(fieldsValue)) if (typeof text === 'string') fields[key] = text;
        throw new ApplicationError(errorKind(response.status), fields, typeof value.code === 'string' ? value.code : null);
      }
      return response;
    },
  };
}
