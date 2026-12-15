import type { DrawNotificationSender, DrawNotificationMessage } from '../../../application/ports/outgoing/message-senders.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { renderTransactionalEmail } from './email-templates.ts';

export class DrawNotificationEmailSender implements DrawNotificationSender {
  private readonly delivery: MailDelivery;
  private readonly appPublicUrl: string;
  constructor(delivery: MailDelivery, appPublicUrl: string) {
    this.delivery = delivery;
    const base = new URL(appPublicUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.search || base.hash) {
      throw new TypeError('Invalid public application URL');
    }
    if (!base.pathname.endsWith('/')) base.pathname += '/';
    this.appPublicUrl = base.toString();
  }

  async send(message: DrawNotificationMessage): Promise<void> {
    const eventUrl = new URL('#events/' + encodeURIComponent(message.eventId), this.appPublicUrl).toString();
    await this.delivery.send(renderTransactionalEmail({
      to: message.email,
      subject: 'Ya puedes ver a quién te toca regalar · TocaRegalo',
      title: '¡El sorteo está listo!',
      paragraphs: [
        'Ya se ha realizado el sorteo de tu evento en TocaRegalo.',
        'Entra para descubrir a quién te toca sorprender. Tu asignación solo se mostrará dentro de tu cuenta.',
      ],
      action: { label: 'Ver a quién me toca', url: eventUrl },
      footerNote: 'Si no esperabas este aviso, puedes ignorar este correo.',
    }));
  }
}
