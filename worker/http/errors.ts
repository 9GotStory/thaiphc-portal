import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ApiErrorResponse } from "../../shared/contracts.ts";
import type { AppBindings } from "../env.ts";

export function jsonApiError(
  c: Context<AppBindings>,
  status: ContentfulStatusCode,
  code: string,
  message: string,
): Response {
  const payload: ApiErrorResponse = {
    error: { code, message },
  };
  return c.json(payload, status);
}
