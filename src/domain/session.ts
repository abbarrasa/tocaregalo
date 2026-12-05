export function isSessionToken(token: string): boolean {
  return /^[a-f0-9]{64}$/.test(token);
}

export function equalCsrfTokens(actual: string, expected: string): boolean {
  if (!isSessionToken(actual) || !isSessionToken(expected)) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}
