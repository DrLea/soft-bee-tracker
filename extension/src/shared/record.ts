// Chrome and window message payloads are untyped at the boundary.
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function readString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  return typeof value === 'string' ? value : null;
}

export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 12 && value.length <= 8192 && !/\s/.test(value);
}
