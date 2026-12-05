import type { IdGenerator } from '../../../application/ports/outgoing/id-generator.ts';

export class UuidGenerator implements IdGenerator {
  generate(): string {
    return crypto.randomUUID();
  }
}
