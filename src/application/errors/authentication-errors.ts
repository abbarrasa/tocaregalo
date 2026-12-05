export class RegistrationConflictError extends Error {
  readonly fields: Record<string, string>;
  constructor(fields: Record<string, string> = {}) {
    super('Registration unavailable.');
    this.name = 'RegistrationConflictError';
    this.fields = fields;
  }
}

export class ProfilePasswordError extends Error {
  constructor() {
    super('Current password is invalid.');
    this.name = 'ProfilePasswordError';
  }
}

export class ProfileConflictError extends Error {
  readonly fields: Record<string, string>;
  constructor(fields: Record<string, string> = {}) {
    super('Profile data conflicts.');
    this.name = 'ProfileConflictError';
    this.fields = fields;
  }
}
