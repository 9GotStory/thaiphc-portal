interface TextRange {
  start: number;
  end: number;
}

/** A number in free text that may be a citizen ID or a bank account. `end` is exclusive. */
export interface SensitiveNumber extends TextRange {
  /** ASCII digits only. */
  digits: string;
}

/** Digits with nothing between them. A number is one group or several. */
interface DigitGroup {
  start: number;
  digits: string;
  /** The dashes, dots, slashes and spaces that separate it from the group before it. */
  gapBefore: string;
}

const CITIZEN_ID_DIGITS = 13;
const MIN_LONG_NUMBER_DIGITS = 10;
/** A shorter stored value is a placeholder, and would match ordinary numbers in a note. */
const MIN_STORED_ACCOUNT_DIGITS = 6;

/** Group lengths, as in the printed form `1-5406-00001-23-4`. */
const CITIZEN_ID_SHAPES = new Set(["13", "1-4-5-2-1"]);
/** As banks print an account: `123-4-56789-0`. One that starts with 0 can be a phone number. */
const BANK_ACCOUNT_SHAPE = "3-1-5-1";
const MOBILE_SHAPES = new Set(["3-3-4", "3-4-3", "3-7", "4-3-3", "4-6", "6-4", "2-4-4", "2-8"]);
const LANDLINE_SHAPES = new Set(["3-6", "3-3-3", "2-3-4", "2-7"]);
const DATE_RE =
  /^(?:\d{1,2}-(?:0?[1-9]|1[0-2])-(?:19|2[0456])\d\d|(?:19|2[05])\d\d-(?:0[1-9]|1[0-2])-\d\d)$/;

/** Clear enough to read apart from a number beside them, although dots or slashes join them. */
const DOTTED_TEXT_RES = [
  // A date: `27/12/2569`, `27.12.2569` or `27/12/69`. Not `27.12.69`, which can end in a time.
  /(?<![\d./])(?:0?[1-9]|[12]\d|3[01])(?:([./])(?:0?[1-9]|1[0-2])\1(?:19|2[0456])\d\d|\/(?:0?[1-9]|1[0-2])\/\d\d)(?![./]?\d)/g,
  // A time: `14.30`.
  /(?<![\d./-])(?:[01]\d|2[0-3])\.[0-5]\d(?![./]?\d)/g,
  // A phone number: `081.234.5678`.
  /(?<![\d./-])0(?:[689]\d\.\d{3}\.\d{4}|[2-7]\d\.\d{3}\.\d{3}|[2-7]\d\.\d{6})(?![-./]?\d)/g,
  // A house number before a landline: `123/4 054 591234`.
  /(?<![\d./-])\d{1,4}\/\d{1,2}(?= +0[2-7])/g,
];

/** Uses ASCII digits, dashes and spaces, and keeps every character at the same position. */
function normalizeNumberText(text: string): string {
  return text
    .replace(/[๐-๙]/g, (digit) => String(digit.charCodeAt(0) - "๐".charCodeAt(0)))
    .replace(/[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g, "-")
    .replace(/[^\S\r\n]|[\u00ad\u200b-\u200f\u2060]/g, " ");
}

function toDigits(text: string): string {
  return text.replace(/\D/g, "");
}

function joinDigits(groups: readonly DigitGroup[]): string {
  return groups.map((group) => group.digits).join("");
}

function shapeOf(groups: readonly DigitGroup[]): string {
  return groups.map((group) => group.digits.length).join("-");
}

/** Joined to the group before it by a dash and no space, so it probably continues that number. */
function followsDash(group: DigitGroup): boolean {
  return /^-+$/.test(group.gapBefore);
}

function followsDotOrSlash(group: DigitGroup): boolean {
  return /[./]/.test(group.gapBefore);
}

function hasSpaces(groups: readonly DigitGroup[]): boolean {
  return groups.slice(1).some((group) => group.gapBefore.includes(" "));
}

/** Splits the text into runs of digit groups that only dashes, dots, slashes and spaces separate. */
function findDigitRuns(normalizedText: string): DigitGroup[][] {
  const runs: DigitGroup[][] = [];
  let previousEnd = -1;
  for (const { 0: digits, index: start } of normalizedText.matchAll(/\d+/g)) {
    const gapBefore = previousEnd < 0 ? "" : normalizedText.slice(previousEnd, start);
    if (/^[-./ ]+$/.test(gapBefore)) {
      runs.at(-1)!.push({ start, digits, gapBefore });
    } else {
      runs.push([{ start, digits, gapBefore: "" }]);
    }
    previousEnd = start + digits.length;
  }
  return runs;
}

/** `123/4 54120 5` is a house number and a postal code, not one number with several separators. */
function mixesSpacesWithDotsOrSlashes(groups: readonly DigitGroup[]): boolean {
  return (
    hasSpaces(groups) &&
    groups.slice(1).some((group) => followsDotOrSlash(group) && !group.gapBefore.includes(" "))
  );
}

function isCitizenId(groups: readonly DigitGroup[]): boolean {
  return CITIZEN_ID_SHAPES.has(shapeOf(groups)) && !mixesSpacesWithDotsOrSlashes(groups);
}

function isPrintedBankAccount(groups: readonly DigitGroup[]): boolean {
  return (
    shapeOf(groups) === BANK_ACCOUNT_SHAPE &&
    !groups[0]!.digits.startsWith("0") &&
    !mixesSpacesWithDotsOrSlashes(groups)
  );
}

/** The last digit of a citizen ID is calculated from the others. */
function hasCitizenIdCheckDigit(groups: readonly DigitGroup[]): boolean {
  const digits = joinDigits(groups);
  if (digits.length !== CITIZEN_ID_DIGITS || digits.startsWith("0")) {
    return false;
  }
  const values = Array.from(digits, Number);
  const sum = values.slice(0, -1).reduce((total, value, index) => total + value * (13 - index), 0);
  return (11 - (sum % 11)) % 10 === values.at(-1);
}

function isPhoneNumber(groups: readonly DigitGroup[]): boolean {
  if (groups.length === 1) {
    return /^0\d{8,9}$/.test(groups[0]!.digits);
  }
  const digits = joinDigits(groups);
  const shape = shapeOf(groups);
  return (
    (/^0[689]\d{8}$/.test(digits) && MOBILE_SHAPES.has(shape)) ||
    (/^0[2-7]\d{7}$/.test(digits) && LANDLINE_SHAPES.has(shape))
  );
}

function isDate(groups: readonly DigitGroup[]): boolean {
  return !hasSpaces(groups) && DATE_RE.test(groups.map((group) => group.digits).join("-"));
}

function isPhoneNumberOrDate(groups: readonly DigitGroup[]): boolean {
  return isPhoneNumber(groups) || isDate(groups);
}

/**
 * Clear also beside other digits. The start of an account written in groups with spaces can look
 * like a landline or like `08 1234 5678`, so those count only when no other digits are left over.
 */
function isClearPhoneNumberOrDate(groups: readonly DigitGroup[]): boolean {
  return isPhoneNumberOrDate(groups) && (!hasSpaces(groups) || /^0[689]\d/.test(groups[0]!.digits));
}

/** The groups from `from` that match, as an end index, or null. No pattern has more digits. */
function matchFrom(
  groups: readonly DigitGroup[],
  from: number,
  maxDigits: number,
  matches: (candidate: readonly DigitGroup[]) => boolean,
): number | null {
  let digitCount = 0;
  for (let to = from + 1; to <= groups.length; to += 1) {
    digitCount += groups[to - 1]!.digits.length;
    if (digitCount > maxDigits) {
      return null;
    }
    if (matches(groups.slice(from, to))) {
      return to;
    }
  }
  return null;
}

/** Whether the groups are phone numbers and dates from start to end, with nothing left over. */
function isOnlyPhoneNumbersAndDates(groups: readonly DigitGroup[]): boolean {
  let position = 0;
  while (position < groups.length) {
    const end = matchFrom(groups, position, MIN_LONG_NUMBER_DIGITS, isPhoneNumberOrDate);
    if (end === null) {
      return false;
    }
    position = end;
  }
  return true;
}

function findDottedText(normalizedText: string): TextRange[] {
  return DOTTED_TEXT_RES.flatMap((pattern) =>
    [...normalizedText.matchAll(pattern)].map(({ 0: found, index }) => ({
      start: index,
      end: index + found.length,
    })),
  );
}

/** The pieces of a run that are outside the ranges. */
function leaveOut(run: readonly DigitGroup[], ranges: readonly TextRange[]): DigitGroup[][] {
  const pieces: DigitGroup[][] = [[]];
  for (const group of run) {
    if (ranges.some(({ start, end }) => start <= group.start && group.start < end)) {
      pieces.push([]);
    } else {
      pieces.at(-1)!.push(group);
    }
  }
  return pieces.filter((piece) => piece.length > 0);
}

function splitAtDotsAndSlashes(run: readonly DigitGroup[]): DigitGroup[][] {
  const pieces: DigitGroup[][] = [];
  run.forEach((group, index) => {
    if (index === 0 || followsDotOrSlash(group)) {
      pieces.push([group]);
    } else {
      pieces.at(-1)!.push(group);
    }
  });
  return pieces;
}

/**
 * Finds the numbers to hide when free text is shown outside the Volunteer Profile: 13-digit
 * numbers, the volunteer's stored bank account, and other numbers of 10 digits or more that do
 * not look like a Thai phone number (9–10 digits starting with 0). Thai digits, dashes and
 * spaces are understood; a line break ends a number. Dots and slashes are understood only in the
 * stored account and in the usual groups of a citizen ID or bank account.
 *
 * Numbers with only spaces between them can be read in more than one way. Clear phone numbers and
 * dates are set aside, and the digits that are left beside each other count as one number.
 */
export function findSensitiveNumbers(
  text: string,
  storedBankAccount: string | null,
): SensitiveNumber[] {
  const found: SensitiveNumber[] = [];

  function hide(groups: readonly DigitGroup[]): void {
    const last = groups.at(-1)!;
    found.push({
      start: groups[0]!.start,
      end: last.start + last.digits.length,
      digits: joinDigits(groups),
    });
  }

  /**
   * Passes each match to `onMatch` and returns the pieces of the run that are left. A dash
   * beside a match means that it is part of a longer number, unless `allowBesideDash` is set.
   */
  function cutOut(
    run: readonly DigitGroup[],
    maxDigits: number,
    matches: (candidate: readonly DigitGroup[]) => boolean,
    onMatch: (groups: readonly DigitGroup[]) => void = () => {},
    allowBesideDash = false,
  ): DigitGroup[][] {
    const left: DigitGroup[][] = [];
    let leftFrom = 0;
    let position = 0;
    while (position < run.length) {
      const startsNumber = allowBesideDash || position === leftFrom || !followsDash(run[position]!);
      const end = startsNumber ? matchFrom(run, position, maxDigits, matches) : null;
      if (end === null || (!allowBesideDash && end < run.length && followsDash(run[end]!))) {
        position += 1;
        continue;
      }
      onMatch(run.slice(position, end));
      left.push(run.slice(leftFrom, position));
      position = end;
      leftFrom = end;
    }
    left.push(run.slice(leftFrom));
    return left.filter((piece) => piece.length > 0);
  }

  const account = toDigits(normalizeNumberText(storedBankAccount ?? ""));
  const isStoredAccount = (groups: readonly DigitGroup[]) =>
    account.length >= MIN_STORED_ACCOUNT_DIGITS && joinDigits(groups) === account;
  // A shorter account could match the end of a phone number, such as `054-591234`.
  const isLongAccount = account.length >= MIN_LONG_NUMBER_DIGITS;

  const normalizedText = normalizeNumberText(text);
  const dottedText = findDottedText(normalizedText);

  findDigitRuns(normalizedText)
    .flatMap((run) => cutOut(run, account.length, isStoredAccount, hide, isLongAccount))
    .flatMap((run) => cutOut(run, CITIZEN_ID_DIGITS, isCitizenId, hide, true))
    .flatMap((run) => cutOut(run, MIN_LONG_NUMBER_DIGITS, isPrintedBankAccount, hide, true))
    .flatMap((run) => leaveOut(run, dottedText))
    .flatMap(splitAtDotsAndSlashes)
    .filter((run) => !isOnlyPhoneNumbersAndDates(run))
    .flatMap((run) => cutOut(run, CITIZEN_ID_DIGITS, hasCitizenIdCheckDigit, hide))
    .flatMap((run) => cutOut(run, MIN_LONG_NUMBER_DIGITS, isClearPhoneNumberOrDate))
    .forEach((run) => {
      const digits = joinDigits(run);
      if (digits.length >= MIN_LONG_NUMBER_DIGITS && !/^0\d{9}$/.test(digits)) {
        hide(run);
      }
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
  return findDigitRuns(normalizeNumberText(text)).some((run) =>
    run.some((_group, index) => {
      // Six digits or more, of which the last four are enough to compare.
      const upToHere = joinDigits(run.slice(Math.max(0, index - 5), index + 1));
      return upToHere.length >= MIN_STORED_ACCOUNT_DIGITS && upToHere.endsWith(lastFourDigits);
    }),
  );
}
