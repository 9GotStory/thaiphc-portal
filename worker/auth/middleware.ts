import type { MiddlewareHandler } from "hono";
import { resolveAppEnvironment, type AppBindings } from "../env.ts";
import { jsonApiError } from "../http/errors.ts";
import { logRefusedSignIn } from "../logging/worker-log.ts";
import {
  classifyAccessJwtError,
  normalizeAccessTeamDomain,
  type AccessJwtVerifier,
} from "./access-jwt.ts";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isLoopbackRequest(requestUrl: string): boolean {
  try {
    const hostname = new URL(requestUrl).hostname.toLowerCase();
    return LOOPBACK_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

export function createAccessAuthMiddleware(
  verifyAccessJwt: AccessJwtVerifier,
): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");

    const appEnv = resolveAppEnvironment(c.env.APP_ENV);

    if (c.env.LOCAL_DEV_AUTH_ENABLED === "true") {
      const hasProductionMarkers =
        appEnv !== "local" ||
        Boolean(c.env.CF_ACCESS_TEAM_DOMAIN?.trim()) ||
        Boolean(c.env.CF_ACCESS_AUD?.trim()) ||
        !isLoopbackRequest(c.req.url);

      if (hasProductionMarkers) {
        logRefusedSignIn("LOCAL_DEV_AUTH_FORBIDDEN");
        return jsonApiError(
          c,
          403,
          "LOCAL_DEV_AUTH_FORBIDDEN",
          "Local development mock identity is forbidden outside isolated localhost APP_ENV=local.",
        );
      }

      const localEmail = c.env.LOCAL_DEV_OPERATOR_EMAIL?.trim() ?? "";
      if (!localEmail || !localEmail.includes("@")) {
        logRefusedSignIn("LOCAL_DEV_AUTH_INVALID_CONFIG");
        return jsonApiError(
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
      logRefusedSignIn("ACCESS_CONFIG_MISSING");
      return jsonApiError(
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
      logRefusedSignIn("ACCESS_CONFIG_INVALID");
      return jsonApiError(
        c,
        403,
        "ACCESS_AUTH_NOT_CONFIGURED",
        "Cloudflare Access team domain configuration is invalid.",
      );
    }

    const token = c.req.header("Cf-Access-Jwt-Assertion")?.trim() ?? "";
    if (!token) {
      logRefusedSignIn("ACCESS_JWT_MISSING");
      return jsonApiError(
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
    } catch (error) {
      logRefusedSignIn(classifyAccessJwtError(error));
      return jsonApiError(
        c,
        403,
        "INVALID_ACCESS_JWT",
        "Cloudflare Access assertion could not be verified.",
      );
    }

    await next();
  };
}
