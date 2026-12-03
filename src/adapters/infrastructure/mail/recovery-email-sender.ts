import type { RecoverySender } from '../../../application/ports/outgoing/message-senders.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { formatEmailDate, renderTransactionalEmail } from './email-templates.ts';

export class RecoveryEmailSender implements RecoverySender {
  private readonly delivery: MailDelivery;
  constructor(delivery: MailDelivery) { this.delivery = delivery; }

  async send(message: { email: string; token: string; expiresAtMs: number }): Promise<void> {
    await this.delivery.send(renderTransactionalEmail({
      to: message.email,
      subject: 'Recupera tu contraseña de TocaRegalo',
      title: 'Recupera el acceso a tu cuenta',
      paragraphs: [
        'Introduce este código junto con tu nueva contraseña en TocaRegalo.',
        `Este código caduca el ${formatEmailDate(message.expiresAtMs)}.`,
      ],
      highlighted: message.token,
      footerNote: 'Si no has solicitado recuperar tu contraseña, puedes ignorar este correo.',
    }));
  }
}
