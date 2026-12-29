/**
 * Everything the Worker writes to Workers Logs goes through this file, so that no entry can
 * hold a token, an email, search text or volunteer data. Entries are objects because Workers
 * Logs indexes their fields.
 */

export type SignInRefusalReason =
  | "ACCESS_CONFIG_MISSING"
  | "ACCESS_CONFIG_INVALID"
  | "ACCESS_KEYS_UNAVAILABLE"
  | "ACCESS_JWT_MISSING"
  | "ACCESS_JWT_MALFORMED"
  | "ACCESS_JWT_UNKNOWN_KEY"
  | "ACCESS_JWT_BAD_SIGNATURE"
  | "ACCESS_JWT_EXPIRED"
  | "ACCESS_JWT_WRONG_AUDIENCE"
  | "ACCESS_JWT_WRONG_ISSUER"
  | "ACCESS_JWT_WITHOUT_EMAIL"
  | "ACCESS_JWT_INVALID"
  | "LOCAL_DEV_AUTH_FORBIDDEN"
  | "LOCAL_DEV_AUTH_INVALID_CONFIG";

/** A refused sign-in is not an audit row, because there is no verified operator. */
export function logRefusedSignIn(reason: SignInRefusalReason): void {
  console.warn({ event: "SIGN_IN_REFUSED", reason });
}

/** The sync goes on without the retired list, so no operator sees this. `code` is a sync error code. */
export function logRetiredListUnavailable(code: string): void {
  console.warn({ event: "RETIRED_LIST_UNAVAILABLE", code });
}

/**
 * Leaves out the error message: JSON and D1 errors can quote the value that they failed on.
 * The stack repeats the message first, so only what follows it is kept.
 */
export function logUnexpectedError(error: Error): void {
  const messageStart = error.stack?.indexOf(error.message) ?? -1;
  console.error({
    event: "UNEXPECTED_ERROR",
    errorName: error.name,
    stack:
      messageStart === -1 ? null : error.stack?.slice(messageStart + error.message.length).trim(),
  });
}
