export {};

const maximumMessageCharacters = 2500;
const maximumSubjectCharacters = 200;
const form = document.querySelector<HTMLFormElement>('#contact-form');
const message = document.querySelector<HTMLTextAreaElement>('#contact-message');
const messageCount = document.querySelector<HTMLElement>('#contact-message-count');
const status = document.querySelector<HTMLElement>('#contact-status');
const submit = document.querySelector<HTMLButtonElement>('#contact-submit');

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function updateMessageCount() {
  if (!message || !messageCount) return;
  const characters = Array.from(message.value);
  if (characters.length > maximumMessageCharacters) message.value = characters.slice(0, maximumMessageCharacters).join('');
  messageCount.textContent = `${Array.from(message.value).length}/${maximumMessageCharacters}`;
}

function clearErrors() {
  form?.querySelectorAll<HTMLElement>('.contact-field-error').forEach(element => { element.textContent = ''; });
  form?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[aria-invalid="true"]').forEach(field => {
    field.removeAttribute('aria-invalid');
  });
}

function showFieldErrors(value: unknown) {
  if (!isRecord(value) || !isRecord(value.fields)) return false;
  let firstInvalid: HTMLInputElement | HTMLTextAreaElement | null = null;
  for (const fieldName of ['name', 'email', 'subject', 'message'] as const) {
    const text = value.fields[fieldName];
    if (typeof text !== 'string') continue;
    const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`#contact-${fieldName}`);
    const error = document.querySelector<HTMLElement>(`#contact-${fieldName}-error`);
    if (!field || !error) continue;
    field.setAttribute('aria-invalid', 'true'); error.textContent = text; firstInvalid ??= field;
  }
  firstInvalid?.focus();
  return firstInvalid !== null;
}

message?.addEventListener('input', updateMessageCount);
document.querySelector<HTMLInputElement>('#contact-subject')?.addEventListener('input', event => {
  const field = event.currentTarget;
  if (!(field instanceof HTMLInputElement)) return;
  field.value = Array.from(field.value).slice(0, maximumSubjectCharacters).join('');
});

form?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!form || !status || !submit) return;
  clearErrors(); status.textContent = '';
  if (!form.checkValidity()) { form.reportValidity(); return; }
  const values = new FormData(form);
  const payload = {
    name: String(values.get('name') ?? ''), email: String(values.get('email') ?? ''),
    subject: String(values.get('subject') ?? ''), message: String(values.get('message') ?? ''),
  };
  submit.disabled = true; submit.textContent = 'Enviando…';
  try {
    const response = await fetch('/api/contact', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const result: unknown = await response.json().catch(() => null);
    if (response.status === 400 && showFieldErrors(result)) {
      status.textContent = 'Revisa los campos indicados.'; return;
    }
    if (response.status === 429) { status.textContent = 'Has alcanzado el límite de envíos. Inténtalo de nuevo dentro de 15 minutos.'; return; }
    if (!response.ok) { status.textContent = 'No se pudo enviar tu consulta. Inténtalo de nuevo más tarde.'; return; }
    form.reset(); updateMessageCount(); status.textContent = 'Gracias por escribirnos. Hemos recibido tu consulta.';
  } catch {
    status.textContent = 'No se pudo enviar tu consulta. Comprueba tu conexión e inténtalo de nuevo.';
  } finally {
    submit.disabled = false; submit.textContent = 'Enviar consulta';
  }
});

updateMessageCount();
