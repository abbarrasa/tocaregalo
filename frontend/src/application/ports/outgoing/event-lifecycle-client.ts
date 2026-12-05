import type { EventState } from '../../models/event.ts';
export interface EventLifecycleClient {
  state(eventId: string): Promise<EventState>;
  draw(eventId: string): Promise<EventState>;
  close(eventId: string): Promise<EventState>;
}
