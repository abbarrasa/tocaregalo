export type SocialCallbackQuery =
  | { kind: 'provider-error' }
  | { kind: 'invalid' }
  | { kind: 'callback'; state: string; code: string };

export function socialCallbackQueryInput(params: URLSearchParams): SocialCallbackQuery {
  if (params.has('error')) return { kind: 'provider-error' };
  const state = params.get('state');
  const code = params.get('code');
  if (!state || !code) return { kind: 'invalid' };
  return { kind: 'callback', state, code };
}
