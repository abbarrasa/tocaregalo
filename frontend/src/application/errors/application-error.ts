export type ApplicationErrorKind =
  | 'network' | 'invalid' | 'unauthorized' | 'forbidden' | 'not-found'
  | 'conflict' | 'rate-limited' | 'too-large' | 'unavailable';

export class ApplicationError extends Error {
  readonly fields: Readonly<Record<string, string>>;
  readonly code: string | null;
  readonly kind: ApplicationErrorKind;

  constructor(kind: ApplicationErrorKind, fields: Readonly<Record<string, string>> = {}, code: string | null = null) {
    super(kind);
    this.name = 'ApplicationError';
    this.kind = kind;
    this.fields = fields;
    this.code = code;
  }
}
