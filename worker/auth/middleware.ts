import type { Context, MiddlewareHandler } from "hono";
import type { ApiErrorResponse } from "../../shared/contracts.ts";
import { resolveAppEnvironment, type AppBindings } from "../env.ts";
import { normalizeAccessTeamDomain, type AccessJwtVerifier } from "./access-jwt.ts";

function jsonAuthError(
  c: Context<AppBindings>,
  status: 401 | 403,
  code: string,
  message: string,
): Response {
  const payload: ApiErrorResponse = {
    error: { code, message },
  };
  return c.json(payload, status);
}

export function createAccessAuthMiddleware(
  verifyAccessJwt: AccessJwtVerifier,
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");

    const appEnv = resolveAppEnvironment(c.env.APP_ENV);

    if (c.env.LOCAL_DEV_AUTH_ENABLED === "true") {
      if (appEnv !== "local") {
        return jsonAuthError(
          c,
          403,
          "LOCAL_DEV_AUTH_FORBIDDEN",
          "Local development mock identity is forbidden outside APP_ENV=local.",
        );
      }

      const localEmail = c.env.LOCAL_DEV_OPERATOR_EMAIL?.trim() ?? "";
      if (!localEmail || !localEmail.includes("@")) {
        return jsonAuthError(
          c,
          403,
          "LOCAL_DEV_AUTH_INVALID_CONFIG",
          "LOCAL_DEV_OPERATOR_EMAIL must be configured with a valid email address.",
        );
      }

      c.set("operator", {
        email: localEmail,
        authMode: "local_dev",
      });
      await next();
      return;
    }

    const rawTeamDomain = c.env.CF_ACCESS_TEAM_DOMAIN?.trim() ?? "";
    const audience = c.env.CF_ACCESS_AUD?.trim() ?? "";

    if (!rawTeamDomain || !audience) {
      return jsonAuthError(
        c,
        403,
        "ACCESS_AUTH_NOT_CONFIGURED",
        "Cloudflare Access verification is not configured for this environment.",
      );
    }

    let teamDomain: string;
    try {
      teamDomain = normalizeAccessTeamDomain(rawTeamDomain);
    } catch {
      return jsonAuthError(
        c,
        403,
        "ACCESS_AUTH_NOT_CONFIGURED",
        "Cloudflare Access team domain configuration is invalid.",
      );
    }

    const token = c.req.header("Cf-Access-Jwt-Assertion")?.trim() ?? "";
    if (!token) {
      return jsonAuthError(
        c,
        401,
        "MISSING_ACCESS_JWT",
        "Authentication via Cloudflare Access is required.",
      );
    }

    try {
      const identity = await verifyAccessJwt({
        token,
        teamDomain,
        audience,
      });

      c.set("operator", {
        email: identity.email,
        authMode: "cloudflare_access",
        subject: identity.subject,
      });
    } catch {
      return jsonAuthError(
        c,
        403,
        "INVALID_ACCESS_JWT",
        "Cloudflare Access assertion could not be verified.",
      );
    }

    await next();
  };
}
