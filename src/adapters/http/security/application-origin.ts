export function applicationOrigin(value: string): string | null {
  try {
    const configured = new URL(value);
    return configured.protocol === 'https:' && configured.origin === value ? configured.origin : null;
  } catch { return null; }
}

export function hasTrustedOrigin(request: Request, configuredOrigin: string): boolean {
  const expected = applicationOrigin(configuredOrigin);
  return expected !== null && request.headers.get('Origin') === expected;
}
