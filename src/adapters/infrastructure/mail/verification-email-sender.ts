import { VerificationDeliveryError } from '../../../application/errors/verification-errors.ts';
import type { VerificationMessage, VerificationSender } from '../../../application/ports/outgoing/verification-sender.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { formatEmailDate, renderTransactionalEmail } from './email-templates.ts';

export class VerificationEmailSender implements VerificationSender {
  private readonly delivery: MailDelivery;
  constructor(delivery: MailDelivery) { this.delivery = delivery; }

  async send(message: VerificationMessage): Promise<void> {
    try {
      await this.delivery.send(renderTransactionalEmail({
        to: message.email,
        subject: 'Confirma tu correo en TocaRegalo',
        title: 'Confirma tu correo electrónico',
        paragraphs: [
          'Introduce este código en TocaRegalo para confirmar tu correo.',
          `Este código caduca el ${formatEmailDate(message.expiresAtMs)}.`,
        ],
        highlighted: message.token,
        footerNote: 'Si no has solicitado verificar esta cuenta, puedes ignorar este correo.',
      }));
    } catch { throw new VerificationDeliveryError(); }
  }
}
