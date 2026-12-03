import type { Clock } from '../../../application/ports/outgoing/clock.ts';

export class SystemClock implements Clock {
  now(): number {
    return Date.now();
  }
}
