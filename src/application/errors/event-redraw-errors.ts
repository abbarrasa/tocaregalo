export type EventRedrawIncompleteReason = 'conflict' | 'more-pending';

export class EventRedrawIncompleteError extends Error {
  readonly reason: EventRedrawIncompleteReason;

  constructor(reason: EventRedrawIncompleteReason) {
    super('Event redraw is incomplete.');
    this.name = 'EventRedrawIncompleteError';
    this.reason = reason;
  }
}
