import { AuthInputError, normalizeEmail } from '../../../domain/authentication.ts';
import { isInvitationToken } from '../../../domain/invitations.ts';
import { pageInput, PaginationInputError, type PageInput } from '../../../domain/pagination.ts';
import { authObject } from './json-object.ts';

export function invitationAcceptanceToken(value: unknown): string | null {
  const body = authObject(value);
  return isInvitationToken(body.token) ? body.token : null;
}

export function invitationEmailInput(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || !('email' in value) || typeof value.email !== 'string') throw new AuthInputError();
  return normalizeEmail(value.email);
}

export type MemberInvitationInput = Readonly<{
  sourceGroupId: string;
  memberAccountId: string;
  destinationGroupId: string;
}>;

export function memberInvitationInput(value: unknown): MemberInvitationInput {
  const body = authObject(value);
  const sourceGroupId = body.sourceGroupId;
  const memberAccountId = body.memberAccountId;
  const destinationGroupId = body.destinationGroupId;
  if (typeof sourceGroupId !== 'string' || !sourceGroupId.trim() || sourceGroupId.length > 256
    || typeof memberAccountId !== 'string' || !memberAccountId.trim() || memberAccountId.length > 256
    || typeof destinationGroupId !== 'string' || !destinationGroupId.trim() || destinationGroupId.length > 256) {
    throw new AuthInputError();
  }
  return { sourceGroupId, memberAccountId, destinationGroupId };
}

export function memberDestinationIdsInput(params: URLSearchParams): string[] {
  const memberAccountIds = params.getAll('memberId');
  if ([...params.keys()].some(key => key !== 'memberId') || memberAccountIds.length < 1 || memberAccountIds.length > 50
    || memberAccountIds.some(id => !id.trim() || id.length > 256)
    || new Set(memberAccountIds).size !== memberAccountIds.length) throw new AuthInputError();
  return memberAccountIds;
}

export function invitationSearchPrefixInput(params: URLSearchParams): string {
  if ([...params.keys()].some(key => key !== 'prefix') || params.getAll('prefix').length !== 1) throw new AuthInputError();
  const prefix = params.get('prefix');
  if (prefix === null || prefix.trim().length < 3 || prefix.trim().length > 254) throw new AuthInputError();
  return prefix.trim().toLowerCase();
}

export function invitationPageInput(limit: string | null, cursor: string | null): PageInput {
  try {
    const page = pageInput(limit, cursor);
    return { limit: page.limit, cursor: page.cursor === null ? null : normalizeEmail(page.cursor) };
  } catch (error) {
    if (error instanceof PaginationInputError) throw new AuthInputError();
    throw error;
  }
}
