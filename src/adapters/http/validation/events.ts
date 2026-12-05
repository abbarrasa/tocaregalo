import { EventInputError, type EventCreation, type EventPageInput } from '../../../domain/events.ts';
import { pageInput, PaginationInputError } from '../../../domain/pagination.ts';

export function eventCreationInput(value: unknown): EventCreation {
  if (typeof value !== 'object' || value === null || Array.isArray(value) || !('closureAtMs' in value)) {
    throw new EventInputError();
  }
  const closureAtMs = value.closureAtMs;
  if (closureAtMs !== null && (typeof closureAtMs !== 'number' || !Number.isSafeInteger(closureAtMs))) {
    throw new EventInputError();
  }
  return { closureAtMs };
}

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
