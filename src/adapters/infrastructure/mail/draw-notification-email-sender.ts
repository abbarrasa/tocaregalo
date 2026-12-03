import type { DrawNotificationSender } from '../../../application/draw-notification-service.ts';
import type { DrawNotificationMessage } from '../../../domain/draw-notifications.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { renderTransactionalEmail } from './email-templates.ts';

export class DrawNotificationEmailSender implements DrawNotificationSender {
  private readonly delivery: MailDelivery;
  constructor(delivery: MailDelivery) { this.delivery = delivery; }

  async send(message: DrawNotificationMessage): Promise<void> {
    await this.delivery.send(renderTransactionalEmail({
      to: message.email,
      subject: 'El sorteo ya no está disponible · TocaRegalo',
      title: 'El sorteo ya no está disponible',
      paragraphs: [
        'El evento en el que participabas se ha cerrado.',
        'Inicia sesión en TocaRegalo para consultar el estado de tus eventos. Este correo no contiene la identidad de ningún destinatario ni permite acceder a asignaciones.',
        `Referencia del evento: ${message.eventId}`,
      ],
      footerNote: 'Este aviso es informativo y no requiere ninguna acción por correo.',
    }));
  }
}
