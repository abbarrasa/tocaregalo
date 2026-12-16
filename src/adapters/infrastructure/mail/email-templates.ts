import type { OutgoingEmail } from '../../../application/ports/outgoing/mail-delivery.ts';

const colors = {
  ivory: '#F7F4ED', paper: '#FFFFFF', ink: '#28212A', muted: '#756960',
  plum: '#552545', coral: '#EE6C65', line: '#E7DFD5',
} as const;

const logoUrl = 'https://tocaregalo.es/gift.svg';

export type EmailAction = Readonly<{ label: string; url: string }>;
export type EmailDetail = Readonly<{ label: string; value: string; boxed?: boolean }>;
export type EmailTemplateInput = Readonly<{
  to: string;
  subject: string;
  title: string;
  paragraphs: readonly string[];
  details?: readonly EmailDetail[];
  eyebrow?: string;
  highlighted?: string;
  action?: EmailAction;
  footerNote?: string;
}>;

export function formatEmailDate(timestampMs: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Madrid',
  }).format(new Date(timestampMs));
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => {
    switch (character) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return character;
    }
  });
}

export function renderTransactionalEmail(input: EmailTemplateInput): OutgoingEmail {
  const paragraphs = input.paragraphs
    .map(value => `<p style="margin:0 0 16px;color:${colors.ink};font:16px/1.6 Arial,Helvetica,sans-serif;white-space:pre-wrap">${escapeHtml(value)}</p>`)
    .join('');
  const details = (input.details ?? []).map(detail => detail.boxed
    ? `<p style="margin:0 0 8px;color:${colors.ink};font:16px/1.6 Arial,Helvetica,sans-serif"><strong>${escapeHtml(detail.label)}:</strong></p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${colors.ivory}" style="margin:0 0 24px;border:1px solid ${colors.line};border-radius:8px"><tr><td style="padding:16px;color:${colors.ink};font:16px/1.6 Arial,Helvetica,sans-serif;white-space:pre-wrap">${escapeHtml(detail.value)}</td></tr></table>`
    : `<p style="margin:0 0 16px;color:${colors.ink};font:16px/1.6 Arial,Helvetica,sans-serif;white-space:pre-wrap"><strong>${escapeHtml(detail.label)}:</strong> ${escapeHtml(detail.value)}</p>`).join('');
  const highlighted = input.highlighted === undefined ? ''
    : `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${colors.ivory}" style="margin:24px 0;border:1px solid ${colors.line};border-radius:8px"><tr><td align="center" style="padding:16px;color:${colors.ink};font:bold 22px/1.4 Arial,Helvetica,sans-serif;letter-spacing:2px;overflow-wrap:anywhere">${escapeHtml(input.highlighted)}</td></tr></table>`;
  const action = input.action === undefined ? ''
    : `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:24px auto"><tr><td align="center" bgcolor="${colors.plum}" style="border-radius:8px"><a href="${escapeHtml(input.action.url)}" style="display:inline-block;border:14px solid ${colors.plum};padding:0 10px;color:#fff;font:bold 16px Arial,Helvetica,sans-serif;text-decoration:none">${escapeHtml(input.action.label)}</a></td></tr></table><p style="margin:0;color:${colors.muted};font:12px/1.5 Arial,Helvetica,sans-serif;overflow-wrap:anywhere;word-break:break-all">Si el botón no funciona, copia este enlace en tu navegador:<br><a href="${escapeHtml(input.action.url)}" style="color:${colors.plum};text-decoration:underline">${escapeHtml(input.action.url)}</a></p>`;
  const footerNote = input.footerNote ?? 'Puedes ignorar este correo si no te resulta relevante.';
  const footerNoteHtml = `<p style="margin:24px 0 0;color:${colors.muted};font:13px/1.6 Arial,Helvetica,sans-serif">${escapeHtml(footerNote)}</p>`;
  const preheader = escapeHtml(input.paragraphs[0] ?? input.title);
  const eyebrow = input.eyebrow === undefined ? ''
    : `<p style="margin:0 0 10px;text-align:center;color:${colors.coral};font:bold 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:1.2px;text-transform:uppercase">${escapeHtml(input.eyebrow)}</p>`;
  const year = new Date().getUTCFullYear();
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head><body style="margin:0;padding:0;background:${colors.ivory};font-family:Arial,Helvetica,sans-serif;color:${colors.ink}"><div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${preheader}</div><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${colors.ivory}" style="border-collapse:collapse"><tr><td align="center" style="padding:24px 12px"><!--[if mso]><table role="presentation" width="600"><tr><td><![endif]--><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;border-collapse:collapse"><tr><td style="padding:12px 0 20px;border-bottom:1px solid ${colors.line}"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse"><tr><td width="34" valign="middle"><img src="${logoUrl}" width="28" height="28" alt="" style="display:block;width:28px;height:28px;border:0"></td><td valign="middle" style="color:${colors.plum};font:bold 20px/1 Arial,Helvetica,sans-serif;letter-spacing:-1px">Toca<span style="color:${colors.coral}">Regalo</span></td><td align="right" valign="middle" style="padding-left:12px;color:${colors.muted};font:12px/1.4 Arial,Helvetica,sans-serif">Compartir. Sorprender. Regalar.</td></tr></table></td></tr><tr><td bgcolor="${colors.paper}" style="padding:28px 24px;border:1px solid ${colors.line};border-radius:12px">${eyebrow}<h1 style="margin:0 0 24px;text-align:center;color:${colors.ink};font:500 28px/1.2 Georgia,'Times New Roman',serif;letter-spacing:-.5px">${escapeHtml(input.title)}</h1>${paragraphs}${details}${highlighted}${action}${footerNoteHtml}<p style="margin:24px 0 0;color:${colors.plum};font:15px/1.6 Arial,Helvetica,sans-serif"><strong>El equipo de TocaRegalo</strong></p></td></tr><tr><td align="center" style="padding:24px 12px;color:${colors.muted};font:12px/1.7 Arial,Helvetica,sans-serif">Este correo se ha generado automáticamente.<br><a href="https://tocaregalo.es" style="color:${colors.plum};text-decoration:underline">tocaregalo.es</a><br><a href="https://tocaregalo.es/privacidad/" style="color:${colors.plum};text-decoration:underline">Privacidad</a> · <a href="https://tocaregalo.es/aviso-legal/" style="color:${colors.plum};text-decoration:underline">Aviso legal</a> · <a href="https://tocaregalo.es/contacto/" style="color:${colors.plum};text-decoration:underline">Contacta con nosotros</a><br>© ${year} TocaRegalo</td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  const textParts = [input.title, '', ...input.paragraphs];
  for (const detail of input.details ?? []) textParts.push(`${detail.label}: ${detail.value}`);
  if (input.highlighted !== undefined) textParts.push('', input.highlighted);
  if (input.action !== undefined) textParts.push('', `${input.action.label}: ${input.action.url}`);
  textParts.push('', 'El equipo de TocaRegalo', '', footerNote, '', 'Este correo se ha generado automáticamente.', 'https://tocaregalo.es', 'Privacidad: https://tocaregalo.es/privacidad/', 'Aviso legal: https://tocaregalo.es/aviso-legal/', 'Contacta con nosotros: https://tocaregalo.es/contacto/', `© ${year} TocaRegalo`);
  return { to: input.to, subject: input.subject, text: textParts.join('\n'), html };
}
