import { MemberInputError } from '../../../domain/members.ts';
import { pageInput, PaginationInputError, type PageInput } from '../../../domain/pagination.ts';

export function memberPageInput(limit: string | null, cursor: string | null): PageInput {
  try { return pageInput(limit, cursor); }
  catch (error) {
    if (error instanceof PaginationInputError) throw new MemberInputError();
    throw error;
  }
}
