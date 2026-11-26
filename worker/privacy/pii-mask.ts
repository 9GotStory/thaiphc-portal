const THIRTEEN_DIGITS_RE = /^\d{13}$/;

/**
 * Masks a Thai 13-digit national ID as `1-5406-xxxxx-xx-x`.
 * Never echoes raw malformed/non-13-digit identifiers back to callers.
 */
export function maskThaiCitizenId(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (THIRTEEN_DIGITS_RE.test(trimmed)) {
    return `${trimmed[0]!}-${trimmed.slice(1, 5)}-xxxxx-xx-x`;
  }
  return "x-xxxx-xxxxx-xx-x";
}
