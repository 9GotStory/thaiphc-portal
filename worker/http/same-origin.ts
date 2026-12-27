import type { MiddlewareHandler } from "hono";
import type { AppBindings } from "../env.ts";
import { jsonApiError } from "./errors.ts";

/**
 * Refuses every request that the browser does not mark as sent by the portal's own pages.
 *
 * Reads are covered too, because some of them write audit rows. Page scripts cannot set
 * `Sec-Fetch-Site`, and every browser the portal supports sends it over HTTPS and on
 * localhost, so a missing header is refused as well. `same-site` is refused because
 * another Worker on the same `workers.dev` subdomain is a different origin.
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
