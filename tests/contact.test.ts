import assert from 'node:assert/strict';
import test from 'node:test';
import { validateContactInquiry } from '../src/domain/contact-inquiry.ts';
import { ContactService } from '../src/application/contact-service.ts';
import { ContactDeliveryError } from '../src/application/errors/contact-errors.ts';
import { ContactEmailSender } from '../src/adapters/infrastructure/mail/contact-email-sender.ts';
import { ResendTransport } from '../src/adapters/infrastructure/mail/resend-transport.ts';
import { authObject } from '../src/adapters/http/validation/json-object.ts';

const valid = { name: ' Ada ', email: ' Ada@Example.test ', subject: 'Ayuda', message: 'Primera línea\nSegunda línea' };

test('contact inquiry normalizes email and enforces field limits without trimming the message', () => {
  const result = validateContactInquiry(valid);
  assert.deepEqual(result, { valid: true, inquiry: { name: 'Ada', email: 'ada@example.test', subject: 'Ayuda', message: valid.message } });
  const invalid = validateContactInquiry({ ...valid, name: 'n'.repeat(101), subject: 's'.repeat(201), message: 'm'.repeat(2501) });
  assert.equal(invalid.valid, false);
  if (!invalid.valid) assert.deepEqual(Object.keys(invalid.fields).sort(), ['message', 'name', 'subject']);
  assert.equal(validateContactInquiry({ ...valid, message: '🙂'.repeat(2500) }).valid, true);
  assert.equal(validateContactInquiry({ ...valid, message: '🙂'.repeat(2501) }).valid, false);
  assert.equal(validateContactInquiry({ ...valid, subject: 'Asunto\r\nBcc: attacker@example.test' }).valid, false);
});

test('contact service validates before limiting, limits before sending and hides provider errors', async () => {
  let allowed = true;
  let checks = 0;
  let sends = 0;
  const service = new ContactService({ async send() { sends++; throw new Error('provider detail'); } }, {
    async allowContact(ip) { checks++; assert.equal(ip, '203.0.113.1'); return allowed; },
  });
  const invalid = await service.submit('203.0.113.1', { ...valid, message: '' });
  assert.equal(typeof invalid, 'object'); assert.equal(checks, 0); assert.equal(sends, 0);
  allowed = false;
  assert.equal(await service.submit('203.0.113.1', valid), 'limited');
  assert.equal(sends, 0);
  allowed = true;
  await assert.rejects(service.submit('203.0.113.1', valid), error => error instanceof ContactDeliveryError && !error.message.includes('provider detail'));
  assert.equal(sends, 1);
});

test('contact email uses configured sender, support recipient, submitted subject and Reply-To', async () => {
  const sender = new ContactEmailSender(new ResendTransport({ apiKey: 'synthetic-key', fromEmail: 'sender@example.test' }, async (url, init) => {
    assert.equal(url, 'https://api.resend.com/emails');
    const body = authObject(JSON.parse(String(init?.body)));
    assert.equal(body.from, 'sender@example.test');
    assert.deepEqual(body.to, ['support@tocaregalo.es']);
    assert.equal(body.subject, 'Ayuda');
    assert.equal(body.reply_to, 'ada@example.test');
    assert.match(String(body.text), /Nombre: Ada/);
    assert.match(String(body.text), /Correo electrónico: ada@example\.test/);
    assert.match(String(body.text), /Consulta: Primera línea\nSegunda línea/);
    assert.match(String(body.html), /&lt;script&gt;/);
    assert.match(String(body.html), /<strong>Nombre:<\/strong>/);
    assert.match(String(body.html), /<strong>Correo electrónico:<\/strong>/);
    assert.match(String(body.html), /<p style="margin:0 0 8px;color:#28212A;font:16px\/1\.6 Arial,Helvetica,sans-serif"><strong>Consulta:<\/strong><\/p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#F7F4ED" style="margin:0 0 24px;border:1px solid #E7DFD5;border-radius:8px"><tr><td style="padding:16px;color:#28212A;font:16px\/1\.6 Arial,Helvetica,sans-serif;white-space:pre-wrap">Primera línea\nSegunda línea<\/td><\/tr><\/table>/);
    assert.match(String(body.html), /white-space:pre-wrap/);
    return new Response(null, { status: 202 });
  }));
  await sender.send({ name: 'Ada <script>', email: 'ada@example.test', subject: 'Ayuda', message: 'Primera línea\nSegunda línea' });
});
