import type { NotificationSender, NotificationMessage } from '../../../application/ports/outgoing/message-senders.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { renderTransactionalEmail } from './email-templates.ts';

export class DrawNotificationEmailSender implements NotificationSender {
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

  async send(message: NotificationMessage): Promise<void> {
    if (message.kind === 'draw-ready') {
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
      return;
    }
    if (message.kind === 'draw-unavailable') {
      const eventUrl = new URL('#events/' + encodeURIComponent(message.eventId), this.appPublicUrl).toString();
      await this.delivery.send(renderTransactionalEmail({
        to: message.email,
        subject: 'El sorteo ya no está disponible · TocaRegalo',
        title: 'El sorteo ya no está disponible',
        paragraphs: [
          'El sorteo de este evento ya no está disponible. Puede haber finalizado o haber cambiado la composición del grupo.',
          'Inicia sesión en TocaRegalo para consultar el estado actualizado de tus eventos. Este correo no incluye asignaciones.',
        ],
        action: { label: 'Consultar evento', url: eventUrl },
        footerNote: 'Este aviso es informativo y no requiere ninguna acción por correo.',
      }));
      return;
    }
    await this.delivery.send(renderTransactionalEmail({
      to: message.email,
      subject: 'Ya no formas parte del grupo · TocaRegalo',
      title: 'Te han eliminado del grupo',
      paragraphs: [
        `La persona propietaria te ha eliminado del grupo «${message.groupName}» en TocaRegalo.`,
        'Ya no tienes acceso a los eventos ni a las asignaciones de ese grupo. Tu cuenta y tu participación en otros grupos no se ven afectadas.',
      ],
      footerNote: 'Si crees que se trata de un error, contacta con la persona propietaria del grupo.',
    }));
  }
}
