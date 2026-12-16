import { afterEach, describe, expect, it, vi } from 'vitest';

function renderForm() {
  document.body.innerHTML = `<form id="contact-form">
    <input id="contact-name" name="name" required value="Ada">
    <span id="contact-name-error" class="contact-field-error"></span>
    <input id="contact-email" name="email" type="email" required value="ada@example.test">
    <span id="contact-email-error" class="contact-field-error"></span>
    <input id="contact-subject" name="subject" required value="Ayuda">
    <span id="contact-subject-error" class="contact-field-error"></span>
    <textarea id="contact-message" name="message" required></textarea>
    <span id="contact-message-count"></span><span id="contact-message-error" class="contact-field-error"></span>
    <button id="contact-submit" type="submit">Enviar consulta</button><p id="contact-status"></p>
  </form>`;
}

async function loadContactForm() {
  await import('../src/contact-form.ts');
}

afterEach(() => { document.body.replaceChildren(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('public contact form', () => {
  it('submits the four fields once and announces success', async () => {
    renderForm();
    (document.querySelector('#contact-message') as HTMLTextAreaElement).value = 'Mi consulta';
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'accepted' }), { status: 202 }));
    vi.stubGlobal('fetch', fetch);
    await loadContactForm();
    document.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('#contact-status')?.textContent).toContain('Hemos recibido'));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('/api/contact', expect.objectContaining({ method: 'POST' }));
    const request = fetch.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual({ name: 'Ada', email: 'ada@example.test', subject: 'Ayuda', message: 'Mi consulta' });
    expect(document.querySelector('#contact-message-count')?.textContent).toBe('0/2500');
  });

  it('caps the message at 2500 Unicode characters and exposes validation errors accessibly', async () => {
    renderForm(); await loadContactForm();
    const message = document.querySelector<HTMLTextAreaElement>('#contact-message');
    expect(message).not.toBeNull();
    if (!message) return;
    message.value = '🙂'.repeat(2501);
    message.dispatchEvent(new Event('input', { bubbles: true }));
    expect(Array.from(message.value)).toHaveLength(2500);
    expect(document.querySelector('#contact-message-count')?.textContent).toBe('2500/2500');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ fields: { email: 'Correo inválido.' } }), { status: 400 }));
    vi.stubGlobal('fetch', fetch);
    document.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('#contact-email')?.getAttribute('aria-invalid')).toBe('true'));
    expect(document.querySelector('#contact-email-error')?.textContent).toBe('Correo inválido.');
    expect(document.activeElement).toBe(document.querySelector('#contact-email'));
  });

  it('shows the rate-limit response without automatically retrying', async () => {
    renderForm();
    (document.querySelector('#contact-message') as HTMLTextAreaElement).value = 'Mi consulta';
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Too many attempts' }), { status: 429 }));
    vi.stubGlobal('fetch', fetch);
    await loadContactForm();
    document.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.querySelector('#contact-status')?.textContent).toContain('15 minutos'));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
