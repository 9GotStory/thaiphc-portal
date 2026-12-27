import type { MiddlewareHandler } from "hono";
import type { AppBindings } from "../env.ts";
import { jsonApiError } from "./errors.ts";

/**
 * Refuses every request that the browser does not mark as sent by the portal's own pages.
 *
 * Reads are covered too: they return volunteer data, and opening a Volunteer Profile is
 * to be audited as a Profile View (ADR-0005). `same-site` is refused because another
 * Worker on the same `workers.dev` subdomain is a different origin.
 *
 * Page scripts cannot set `Sec-Fetch-Site`. A missing header is refused as well: every
 * browser that Tailwind CSS v4 supports (Chrome 111, Safari 16.4, Firefox 128) sends it.
 */
export function createSameOriginMiddleware(): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    if (c.req.header("Sec-Fetch-Site") !== "same-origin") {
      return jsonApiError(
        c,
        403,
        "CROSS_ORIGIN_REQUEST_REFUSED",
        "Only requests from the portal's own pages are accepted.",
      );
    }
    await next();
  };
}
