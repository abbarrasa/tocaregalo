import type { SocialProviderId } from '../../../domain/social-auth.ts';

export interface OAuthStateStore {
  insert(stateHash: string, provider: SocialProviderId, nowMs: number, ttlMs: number): Promise<void>;
  consume(stateHash: string, provider: SocialProviderId, nowMs: number): Promise<string | null>;
  find(stateHash: string, provider: SocialProviderId, nowMs: number): Promise<boolean>;
}
