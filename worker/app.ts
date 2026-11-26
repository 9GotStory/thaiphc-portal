import { Hono } from "hono";
import {
  SONG_GEOGRAPHIC_SCOPE,
  type ApiErrorResponse,
  type OperatorSessionResponse,
} from "../shared/contracts.ts";
import { writeAuditLog } from "./audit/audit-log.ts";
import { createJoseAccessJwtVerifier, type AccessJwtVerifier } from "./auth/access-jwt.ts";
import { createAccessAuthMiddleware } from "./auth/middleware.ts";
import { isGate0ProbeEnabled, resolveAppEnvironment, type AppBindings } from "./env.ts";
import { runGate0EgressProbe } from "./gate0/probe.ts";
import { createThaiPhcGate0Gateway } from "./gate0/thaiphc-gateway.ts";

export interface AppDependencies {
  verifyAccessJwt?: AccessJwtVerifier;
  thaiPhcFetch?: typeof fetch;
}

export function createApp(deps?: AppDependencies): Hono<AppBindings> {
  const app = new Hono<AppBindings>();
  const verifyAccessJwt = deps?.verifyAccessJwt ?? createJoseAccessJwtVerifier();
  const thaiPhcGateway = createThaiPhcGate0Gateway(deps?.thaiPhcFetch);

  app.use("/api/*", createAccessAuthMiddleware(verifyAccessJwt));

  app.get("/api/me", (c) => {
    const operator = c.get("operator");
    const response: OperatorSessionResponse = {
      operator: {
        email: operator.email,
        authMode: operator.authMode,
      },
      environment: {
        appEnv: resolveAppEnvironment(c.env.APP_ENV),
        geographicScope: SONG_GEOGRAPHIC_SCOPE,
        gate0ProbeEnabled: isGate0ProbeEnabled(c.env),
      },
    };
    return c.json(response, 200);
  });

  app.post("/api/gate0/probe", async (c) => {
    if (!isGate0ProbeEnabled(c.env)) {
      const errorBody: ApiErrorResponse = {
        error: {
          code: "GATE0_PROBE_DISABLED",
          message: "Gate 0 egress probe is restricted to staging and local environments.",
        },
      };
      return c.json(errorBody, 403);
    }

    const username = c.env.THAIPHC_USERNAME?.trim() ?? "";
    const password = c.env.THAIPHC_PASSWORD?.trim() ?? "";
    if (!username || !password) {
      const errorBody: ApiErrorResponse = {
        error: {
          code: "UPSTREAM_CREDENTIALS_NOT_CONFIGURED",
          message: "ThaiPHC Worker Secrets are not configured for this environment.",
        },
      };
      return c.json(errorBody, 503);
    }

    const operator = c.get("operator");
    const report = await runGate0EgressProbe(thaiPhcGateway, { username, password });

    await writeAuditLog(c.env.DB, {
      actorEmail: operator.email,
      actionType: "GATE0_PROBE",
      targetId: "gate0",
      metadata: {
        overallStatus: report.overallStatus,
        goNoGoRecommendation: report.goNoGoRecommendation,
        totalLatencyMs: report.totalLatencyMs,
        subrequestCount: report.subrequestCount,
        loginStatus: report.steps.login.httpStatus,
        assignmentsStatus: report.steps.assignments.httpStatus,
        singleProfileStatus: report.steps.singleProfile.httpStatus,
      },
      createdAtUtc: report.executedAtUtc,
    });

    return c.json(report, 200);
  });

  app.all("/api/*", (c) => {
    const errorBody: ApiErrorResponse = {
      error: {
        code: "NOT_FOUND",
        message: "API route not found.",
      },
    };
    return c.json(errorBody, 404);
  });

  app.all("*", async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(
        c.req.raw as unknown as Parameters<typeof c.env.ASSETS.fetch>[0],
      ) as unknown as Promise<Response>;
    }
    return c.text("Not Found", 404);
  });

  return app;
}
