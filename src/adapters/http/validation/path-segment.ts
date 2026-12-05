/** Decode one URL path segment while leaving route-specific error mapping to the caller. */
export function decodePathSegment(value: string): string {
  return decodeURIComponent(value);
}
