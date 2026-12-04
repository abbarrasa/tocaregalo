import { AuthInputError, normalizeEmail } from '../../../domain/authentication.ts';
import { pageInput, PaginationInputError, type PageInput } from '../../../domain/pagination.ts';

export function invitationPageInput(limit: string | null, cursor: string | null): PageInput {
  try {
    const page = pageInput(limit, cursor);
    return { limit: page.limit, cursor: page.cursor === null ? null : normalizeEmail(page.cursor) };
  } catch (error) {
    if (error instanceof PaginationInputError) throw new AuthInputError();
    throw error;
  }
}
