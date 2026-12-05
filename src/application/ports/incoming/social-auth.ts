import type { SocialProviderFailureReason } from '../../errors/social-auth-errors.ts';

export interface StartSocialAuth {
  execute(): Promise<{ state: string; stateHash: string; authorizationUrl: string } | null>;
}

export type CompleteSocialAuthResult =
  | { kind: 'invalid' }
  | { kind: 'unavailable' }
  | { kind: 'provider-error'; reason: SocialProviderFailureReason }
  | { kind: 'provider-failure'; cause: unknown }
  | { kind: 'authenticated'; token: string; remainingMs: number };

export interface CompleteSocialAuth {
  execute(input: {
    state: string;
    browserBinding: string | null;
    code: string;
    sessionTtlSeconds: string;
  }): Promise<CompleteSocialAuthResult>;
}
