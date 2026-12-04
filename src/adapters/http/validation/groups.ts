import { GroupInputError, type GroupPageInput } from '../../../domain/groups.ts';
import { pageInput, PaginationInputError } from '../../../domain/pagination.ts';

export function groupPageInput(limit: string | null, cursor: string | null): GroupPageInput {
  try { return pageInput(limit, cursor); }
  catch (error) {
    if (error instanceof PaginationInputError) throw new GroupInputError();
    throw error;
  }
}
