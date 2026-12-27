/** A number in free text that may be a citizen ID or a bank account. `end` is exclusive. */
export interface SensitiveNumber {
  start: number;
  end: number;
  /** ASCII digits only. */
  digits: string;
}

const CITIZEN_ID_DIGITS = 13;
const MIN_LONG_NUMBER_DIGITS = 10;
/** A shorter stored value is a placeholder, and would match ordinary numbers in a note. */
const MIN_STORED_ACCOUNT_DIGITS = 6;

// A number does not start or end inside a longer one, or at a dash that continues it.
const START = String.raw`(?<!\d)(?<!\d-)`;
const END = String.raw`(?!-?\d)`;

const MOBILE = String.raw`0[689](?:\d[ -]?\d{3}[ -]?\d{4}|\d[ -]?\d{4}[ -]?\d{3}|[ -]?\d{4}[ -]?\d{4})`;
// Not with spaces: the start of a 12-digit account in groups of three would look the same.
const LANDLINE = String.raw`0[2-7]\d?-?\d{3}-?\d{3,4}`;
const PHONE = String.raw`(?:0\d{8,9}|${MOBILE}|${LANDLINE})`;
const DATE = String.raw`(?:\d{1,2}-(?:0?[1-9]|1[0-2])-(?:19|2[0456])\d\d|(?:19|2[05])\d\d-(?:0[1-9]|1[0-2])-\d\d)`;

const DIGIT_RUN = /\d(?:[ -]*\d)*/g;
const CITIZEN_ID = new RegExp(
  String.raw`${START}(?:\d{13}|\d[ -]+\d{4}[ -]+\d{5}[ -]+\d\d[ -]+\d)${END}`,
  "g",
);
const PHONES_OR_DATE = new RegExp(`${START}(?:${PHONE}(?:[ -]*${PHONE})*|${DATE})${END}`, "g");
const UNBROKEN_LONG_NUMBER = new RegExp(String.raw`${START}\d{10,}${END}`, "g");
const PHONE_LENGTH_FROM_ZERO = /^0\d{9}$/;

/** Uses ASCII digits, dashes and spaces, and keeps every character at the same position. */
function normalizeNumberText(text: string): string {
  return text
    .replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - "๐".charCodeAt(0)))
    .replace(/[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g, "-")
    .replace(/[^\S\r\n]|[\u00ad\u200b-\u200d\u2060]/g, " ");
}

function toDigits(text: string): string {
  return text.replace(/\D/g, "");
}

/**
 * Finds the numbers to hide when free text is shown outside the Volunteer Profile: 13-digit
 * numbers, the volunteer's stored bank account, and other numbers of 10 digits or more that do
 * not look like a Thai phone number (9–10 digits starting with 0). Thai digits, dashes and
 * spaces are understood; a line break ends a number.
 *
 * Numbers with only spaces between them can be read in more than one way. The order below decides:
 * phone numbers and dates are set aside when they are clear, and what is left counts as one number.
 */
export function findSensitiveNumbers(
  text: string,
  storedBankAccount: string | null,
): SensitiveNumber[] {
  const found: SensitiveNumber[] = [];
  let remaining = normalizeNumberText(text);

  /** Takes matches out of the text, so that later steps see only what is left. */
  function take(
    pattern: RegExp,
    {
      sensitive = true,
      when = () => true,
    }: {
      sensitive?: boolean;
      when?: (digits: string) => boolean;
    } = {},
  ): void {
    remaining = remaining.replace(pattern, (match: string, start: number) => {
      const digits = toDigits(match);
      if (!when(digits)) {
        return match;
      }
      if (sensitive) {
        found.push({ start, end: start + match.length, digits });
      }
      return "\n".repeat(match.length);
    });
  }

  take(DIGIT_RUN, { when: (digits) => digits.length === CITIZEN_ID_DIGITS });
  const accountDigits = toDigits(normalizeNumberText(storedBankAccount ?? ""));
  if (accountDigits.length >= MIN_STORED_ACCOUNT_DIGITS) {
    const typedAccount = Array.from(accountDigits).join("[ -]*");
    take(new RegExp(String.raw`(?<!\d)${typedAccount}(?!\d)`, "g"));
  }
  take(CITIZEN_ID);
  take(PHONES_OR_DATE, { sensitive: false });
  take(UNBROKEN_LONG_NUMBER);
  take(DIGIT_RUN, {
    when: (digits) =>
      digits.length >= MIN_LONG_NUMBER_DIGITS && !PHONE_LENGTH_FROM_ZERO.test(digits),
  });

  return found.sort((a, b) => a.start - b.start);
}

/**
 * Whether to warn before saving a note. The browser holds only the masked bank account, so a
 * number that ends with the same four digits counts as the account. This can warn once too often,
 * which is safe because the warning does not block.
 */
export function mayContainSensitiveNumber(text: string, bankAccountMasked: string | null): boolean {
  if (findSensitiveNumbers(text, null).length > 0) {
    return true;
  }
  const lastFourDigits = toDigits(bankAccountMasked ?? "");
  if (lastFourDigits.length !== 4) {
    return false;
  }
  const typedEnding = Array.from(lastFourDigits).join("[ -]*");
  const sixDigitsOrMore = String.raw`\d[ -]*\d[ -]*${typedEnding}(?!\d)`;
  return new RegExp(sixDigitsOrMore).test(normalizeNumberText(text));
}
