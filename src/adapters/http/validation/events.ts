import { EventInputError, type EventPageInput } from '../../../domain/events.ts';
import { pageInput, PaginationInputError } from '../../../domain/pagination.ts';

export function eventPageInput(limit: string | null, cursor: string | null): EventPageInput {
  let page: ReturnType<typeof pageInput>;
  try { page = pageInput(limit, cursor); }
  catch (error) {
    if (error instanceof PaginationInputError) throw new EventInputError();
    throw error;
  }
  if (page.cursor === null) return { limit: page.limit, cursor: null };
  let value: unknown;
  try { value = JSON.parse(page.cursor); }
  catch (error) {
    if (error instanceof SyntaxError) throw new EventInputError();
    throw error;
  }
  if (!Array.isArray(value) || value.length !== 3 || value[0] !== 1
    || typeof value[1] !== 'number' || !Number.isSafeInteger(value[1])
    || typeof value[2] !== 'string' || !value[2].trim()) throw new EventInputError();
  return { limit: page.limit, cursor: { createdAtMs: value[1], id: value[2] } };
}
