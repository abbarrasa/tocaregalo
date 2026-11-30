export type OutgoingEmail = Readonly<{
  to: string;
  subject: string;
  text: string;
  html: string;
}>;

/** Provider-neutral boundary for delivering a fully composed email. */
export interface MailDelivery {
  send(message: OutgoingEmail): Promise<void>;
}

export class MailDeliveryError extends Error {
  constructor() { super('Mail delivery unavailable.'); this.name = 'MailDeliveryError'; }
}
