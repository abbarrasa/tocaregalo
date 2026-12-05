import { GroupInputError, type GroupPageInput } from '../../../domain/groups.ts';
import { pageInput, PaginationInputError } from '../../../domain/pagination.ts';
import { normalizedName } from '../../../domain/validation.ts';

export function groupNameInput(value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)
    || !('name' in value) || typeof value.name !== 'string') throw new GroupInputError();
  try { return normalizedName(value.name); }
  catch (error) {
    if (error instanceof RangeError) throw new GroupInputError();
    throw error;
  }
}

export function groupPageInput(limit: string | null, cursor: string | null): GroupPageInput {
  try { return pageInput(limit, cursor); }
  catch (error) {
    if (error instanceof PaginationInputError) throw new GroupInputError();
    throw error;
  }
}
