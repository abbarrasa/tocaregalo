import type { InvitationMessage, InvitationSender } from '../../../application/ports/outgoing/message-senders.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { formatEmailDate, renderTransactionalEmail } from './email-templates.ts';

export class InvitationEmailSender implements InvitationSender {
  private readonly delivery: MailDelivery;
  private readonly applicationOrigin: string;
  constructor(delivery: MailDelivery, applicationOrigin: string) {
    this.delivery = delivery;
    this.applicationOrigin = applicationOrigin;
  }

  async send(message: InvitationMessage): Promise<void> {
    await this.delivery.send(renderTransactionalEmail({
      to: message.email,
      subject: 'Invitación a un grupo de TocaRegalo',
      title: 'Te han invitado a participar',
      eyebrow: 'Un regalo para ti',
      paragraphs: [
        `Te han invitado al grupo ${message.groupName} en TocaRegalo.`,
        'Inicia sesión e introduce el código para aceptar. Si aún no tienes cuenta, regístrate con este mismo correo e inicia sesión antes de aceptar.',
        `Este código caduca el ${formatEmailDate(message.expiresAtMs)}.`,
      ],
      highlighted: message.token,
      footerNote: 'Si no quieres aceptar la invitación, puedes ignorar este correo.',
      action: { label: 'Ir a invitaciones', url: new URL('/#invitations', this.applicationOrigin).toString() },
    }));
  }
}
