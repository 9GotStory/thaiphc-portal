import { findSensitiveNumbers } from "../../shared/sensitive-numbers.ts";

const THIRTEEN_DIGITS_RE = /^\d{13}$/;
const DIGITS_ONLY_RE = /^\d{6,18}$/;
const HAS_ANY_DIGIT_RE = /\d/;

/**
 * Masks a Thai 13-digit national ID as `1-5406-xxxxx-xx-x`.
 * Non-digit placeholders (e.g. "-", "unknown") return null; malformed digit strings
 * mask safely as `x-xxxx-xxxxx-xx-x` without ever echoing raw input.
 */
export function maskThaiCitizenId(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || !HAS_ANY_DIGIT_RE.test(trimmed)) {
    return null;
  }
  if (THIRTEEN_DIGITS_RE.test(trimmed)) {
    return `${trimmed[0]!}-${trimmed.slice(1, 5)}-xxxxx-xx-x`;
  }
  return "x-xxxx-xxxxx-xx-x";
}

/**
 * Masks a bank account number as `xxx-x-xx123-4` (preserving only the final 4 digits for
 * valid 6–18 digit numbers). Non-digit placeholders return null; malformed digit strings
 * mask safely as `xxx-x-xxxxx-x` without ever echoing raw input.
 */
export function maskBankAccountNumber(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || !HAS_ANY_DIGIT_RE.test(trimmed)) {
    return null;
  }
  const compact = trimmed.replace(/[-\s]/g, "");
  if (DIGITS_ONLY_RE.test(compact)) {
    const last4 = compact.slice(-4);
    return `xxx-x-xx${last4.slice(0, 3)}-${last4[3]!}`;
  }
  return "xxx-x-xxxxx-x";
}

/**
 * Masks citizen IDs and bank accounts typed into a Tracking Note, for output outside the
 * Volunteer Profile and Full Audit Export. The stored text is never changed.
 */
export function maskNoteText(noteText: string, storedBankAccount: string | null): string {
  let masked = "";
  let position = 0;
  for (const { start, end, digits } of findSensitiveNumbers(noteText, storedBankAccount)) {
    const replacement = THIRTEEN_DIGITS_RE.test(digits)
      ? maskThaiCitizenId(digits)
      : maskBankAccountNumber(digits);
    masked += noteText.slice(position, start) + (replacement ?? "");
    position = end;
  }
  return masked + noteText.slice(position);
}
