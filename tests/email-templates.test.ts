import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml, formatEmailDate, renderTransactionalEmail } from '../src/adapters/infrastructure/mail/email-templates.ts';

test('transactional email follows the app header and keeps HTML and plain-text alternatives', () => {
  const email = renderTransactionalEmail({
    to: 'person@example.test', subject: 'Invitación', title: 'Te han invitado a participar',
    paragraphs: ['Te han invitado al grupo Amigos.'], eyebrow: 'Un regalo para ti', highlighted: '123456',
    action: { label: 'Ir a invitaciones', url: 'https://app.example.test/#invitations' },
  });
  assert.equal(email.to, 'person@example.test');
  for (const color of ['#F7F4ED', '#552545', '#28212A', '#FFFFFF', '#E7DFD5', '#756960', '#EE6C65']) {
    assert.ok(email.html.includes(color), `expected palette color ${color}`);
  }
  assert.doesNotMatch(email.html, /#(?:faf5e9|fffdf8|30282d|633650|e8ddd5|62535e|a44250|c49a65)/i);
  assert.match(email.html, /role="presentation"/);
  assert.match(email.html, /https:\/\/tocaregalo\.es\/gift\.svg/);
  assert.match(email.html, /Compartir\. Sorprender\. Regalar\./);
  assert.match(email.html, /color:#EE6C65[^>]*text-transform:uppercase/);
  assert.match(email.html, /color:#552545[^>]*>Toca<span style="color:#EE6C65">Regalo/);
  assert.match(email.html, /color:#28212A;font:500 28px/);
  assert.match(email.html, /border-bottom:1px solid #E7DFD5/);
  assert.match(email.html, /Ir a invitaciones/);
  assert.match(email.html, /Si el botón no funciona/);
  assert.match(email.html, /Este correo se ha generado automáticamente/);
  assert.match(email.html, /href="https:\/\/tocaregalo\.es\/privacidad\/"[^>]*>Privacidad<\/a>/);
  assert.match(email.html, /href="https:\/\/tocaregalo\.es\/aviso-legal\/"[^>]*>Aviso legal<\/a>/);
  assert.match(email.html, /href="https:\/\/tocaregalo\.es\/contacto\/"[^>]*>Contacta con nosotros<\/a>/);
  assert.match(email.text, /123456/);
  assert.match(email.text, /Ir a invitaciones: https:\/\/app\.example\.test\/#invitations/);
  assert.match(email.text, /El equipo de TocaRegalo/);
  assert.match(email.text, /Privacidad: https:\/\/tocaregalo\.es\/privacidad\//);
  assert.match(email.text, /Aviso legal: https:\/\/tocaregalo\.es\/aviso-legal\//);
  assert.match(email.text, /Contacta con nosotros: https:\/\/tocaregalo\.es\/contacto\//);
});

test('email expiry dates are formatted for Spanish readers in mainland Spain time', () => {
  assert.equal(formatEmailDate(Date.UTC(2026, 10, 30, 13, 45)), '30 de noviembre de 2026 a las 14:45');
});

test('dynamic email content is escaped in HTML while preserved in plain text', () => {
  const dangerous = '<img src=x onerror="run()"> & \'quoted\'';
  const email = renderTransactionalEmail({
    to: 'person@example.test', subject: 'Aviso', title: dangerous, paragraphs: [dangerous], highlighted: dangerous,
  });
  assert.equal(escapeHtml(dangerous), '&lt;img src=x onerror=&quot;run()&quot;&gt; &amp; &#39;quoted&#39;');
  assert.equal(email.html.includes(dangerous), false);
  assert.ok(email.html.includes(escapeHtml(dangerous)));
  assert.ok(email.text.includes(dangerous));
});
