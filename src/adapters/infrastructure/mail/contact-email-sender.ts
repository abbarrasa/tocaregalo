import type { ContactInquiry } from '../../../domain/contact-inquiry.ts';
import type { ContactSender } from '../../../application/ports/outgoing/contact.ts';
import type { MailDelivery } from '../../../application/ports/outgoing/mail-delivery.ts';
import { renderTransactionalEmail } from './email-templates.ts';

const supportAddress = 'support@tocaregalo.es';

export class ContactEmailSender implements ContactSender {
  private readonly delivery: MailDelivery;
  constructor(delivery: MailDelivery) { this.delivery = delivery; }

  async send(inquiry: ContactInquiry): Promise<void> {
    const message = renderTransactionalEmail({
      to: supportAddress,
      subject: inquiry.subject,
      title: 'Nueva consulta desde TocaRegalo',
      eyebrow: 'Formulario de contacto',
      paragraphs: [],
      details: [
        { label: 'Nombre', value: inquiry.name },
        { label: 'Correo electrónico', value: inquiry.email },
        { label: 'Consulta', value: inquiry.message, boxed: true },
      ],
      footerNote: 'Consulta recibida desde la página pública de contacto.',
    });
    await this.delivery.send({ ...message, replyTo: inquiry.email });
  }
}
