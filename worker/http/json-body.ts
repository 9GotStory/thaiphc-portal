import type { Context } from "hono";
import type { AppBindings } from "../env.ts";
import { jsonApiError } from "./errors.ts";

type JsonBodyText = { ok: true; text: string } | { ok: false; response: Response };

/**
 * Reads a request body that must be declared as `application/json`.
 * An empty body needs no type; the caller decides whether a body is required.
 */
export async function readJsonBodyText(c: Context<AppBindings>): Promise<JsonBodyText> {
  const text = await c.req.text();
  const mediaType = c.req.header("Content-Type")?.split(";")[0]?.trim().toLowerCase();
  if (text.length > 0 && mediaType !== "application/json") {
    return {
      ok: false,
      response: jsonApiError(
        c,
        415,
        "JSON_BODY_REQUIRED",
        "Request body must be sent as application/json.",
      ),
    };
  }
  return { ok: true, text };
}
