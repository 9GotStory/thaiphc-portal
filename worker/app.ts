import { Hono, type Context } from "hono";
import {
  SONG_GEOGRAPHIC_SCOPE,
  type ApiErrorResponse,
  type OperatorSessionResponse,
  type PlanSyncRequest,
  type SyncRunsResponse,
} from "../shared/contracts.ts";
import { ActionLimitError } from "./audit/action-limits.ts";
import { writeAuditLog } from "./audit/audit-log.ts";
import { createJoseAccessJwtVerifier, type AccessJwtVerifier } from "./auth/access-jwt.ts";
import { createAccessAuthMiddleware } from "./auth/middleware.ts";
import { isGate0ProbeEnabled, resolveAppEnvironment, type AppBindings } from "./env.ts";
import { DashboardQueryError, getDashboardSummary } from "./dashboard/dashboard-summary.ts";
import { runGate0EgressProbe } from "./gate0/probe.ts";
import { createThaiPhcGate0Gateway } from "./gate0/thaiphc-gateway.ts";
import { jsonApiError } from "./http/errors.ts";
import { readJsonBodyText } from "./http/json-body.ts";
import { createSameOriginMiddleware } from "./http/same-origin.ts";
import { logUnexpectedError } from "./logging/worker-log.ts";
import { listVolunteerAuditRows, VolunteerQueryError } from "./volunteers/volunteer-list.ts";
import { exportVolunteers } from "./volunteers/volunteer-export.ts";
import { getVolunteerProfileDetail } from "./volunteers/volunteer-detail.ts";
import { revealVolunteerPii } from "./volunteers/volunteer-reveal.ts";
import { recordRetirementReason } from "./volunteers/retirements.ts";
import { createTrackingNote, updateTrackingNote } from "./volunteers/tracking-notes.ts";
import {
  getActiveSyncRun,
  listSyncRunFailures,
  listSyncRuns,
  pauseManualSync,
  planManualSync,
  retryFailedSyncRun,
  stepManualSync,
  SyncEngineError,
} from "./sync/sync-engine.ts";
import { createThaiPhcSyncGateway } from "./sync/thaiphc-sync-gateway.ts";

export interface AppDependencies {
  verifyAccessJwt?: AccessJwtVerifier;
  thaiPhcFetch?: typeof fetch;
  now?: () => number;
}

function mapSyncEngineError(c: Context<AppBindings>, error: unknown): Response {
  if (error instanceof SyncEngineError) {
    if (error.activeRun) {
      return c.json(
        {
          error: { code: error.code, message: error.message },
          activeRun: error.activeRun,
        },
        error.status,
      );
    }
    return jsonApiError(c, error.status, error.code, error.message);
  }
  throw error;
}

function mapVolunteerError(c: Context<AppBindings>, error: unknown): Response {
  if (error instanceof VolunteerQueryError) {
    return jsonApiError(c, error.status, error.code, error.message);
  }
  if (error instanceof ActionLimitError) {
    const payload: ApiErrorResponse = {
      error: { code: error.code, message: error.message, retryAtUtc: error.retryAtUtc },
    };
    return c.json(payload, 429);
  }
  throw error;
}

function extractVolunteerFilterQueryParams(c: Context<AppBindings>) {
  return {
    subdistrict: c.req.query("subdistrict") ?? null,
    village: c.req.query("village") ?? null,
    healthService: c.req.query("healthService") ?? null,
    severity: c.req.query("severity") ?? null,
    ruleCode: c.req.query("ruleCode") ?? null,
    presenceStatus: c.req.query("presenceStatus") ?? null,
    allowanceStatus: c.req.query("allowanceStatus") ?? null,
    hasNote: c.req.query("hasNote") ?? null,
    q: c.req.query("q") ?? null,
  };
}

async function parseVolunteerJsonBody(
  c: Context<AppBindings>,
  errorCode: string,
): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  const received = await readJsonBodyText(c);
  if (!received.ok) {
    return received;
  }
  try {
    return { ok: true, body: JSON.parse(received.text) };
  } catch {
    return {
      ok: false,
      response: jsonApiError(c, 400, errorCode, "Request body contains invalid JSON."),
    };
  }
}

/** Reads the JSON object of a sync request. An empty body counts as an empty object. */
async function parseSyncJsonBody(
  c: Context<AppBindings>,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; response: Response }> {
  const received = await readJsonBodyText(c);
  if (!received.ok) {
    return received;
  }
  if (received.text.trim().length === 0) {
    return { ok: true, body: {} };
  }
  const refuse = (message: string) => ({
    ok: false as const,
    response: jsonApiError(c, 400, "INVALID_SYNC_REQUEST", message),
  });
  try {
    const parsed: unknown = JSON.parse(received.text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return refuse("Request body must be a JSON object.");
    }
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return refuse("Request body contains invalid JSON.");
  }
}

export function createApp(deps?: AppDependencies): Hono<AppBindings> {
  const app = new Hono<AppBindings>();
  const verifyAccessJwt = deps?.verifyAccessJwt ?? createJoseAccessJwtVerifier();
  const thaiPhcGate0Gateway = createThaiPhcGate0Gateway(deps?.thaiPhcFetch);
  const thaiPhcSyncGateway = createThaiPhcSyncGateway(deps?.thaiPhcFetch);
  const nowFn = deps?.now ?? Date.now;

  // Replaces the Hono handler, which logs the whole error.
  app.onError((error, c) => {
    logUnexpectedError(error);
    return c.text("Internal Server Error", 500);
  });

  app.use("/api/*", createAccessAuthMiddleware(verifyAccessJwt));
  app.use("/api/*", createSameOriginMiddleware());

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

  app.get("/api/dashboard/summary", async (c) => {
    const subdistrictCode = c.req.query("subdistrict") ?? null;
    const healthServiceCode = c.req.query("healthService") ?? null;
    try {
      const summary = await getDashboardSummary(c.env.DB, {
        subdistrictCode,
        healthServiceCode,
      });
      return c.json(summary, 200);
    } catch (error) {
      if (error instanceof DashboardQueryError) {
        return jsonApiError(c, error.status, error.code, error.message);
      }
      throw error;
    }
  });

  app.get("/api/volunteers", async (c) => {
    const operator = c.get("operator");
    try {
      const response = await listVolunteerAuditRows(
        c.env.DB,
        {
          ...extractVolunteerFilterQueryParams(c),
          page: c.req.query("page") ?? null,
          pageSize: c.req.query("pageSize") ?? null,
        },
        operator.email,
        nowFn,
      );
      return c.json(response, 200);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.post("/api/export/volunteers", async (c) => {
    const operator = c.get("operator");
    try {
      const response = await exportVolunteers(
        c.env.DB,
        {
          mode: c.req.query("mode") ?? null,
          ...extractVolunteerFilterQueryParams(c),
        },
        operator.email,
        nowFn,
      );
      return c.json(response, 200);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.get("/api/volunteers/:osmId", async (c) => {
    const operator = c.get("operator");
    try {
      const detail = await getVolunteerProfileDetail(
        c.env.DB,
        c.req.param("osmId"),
        operator.email,
        nowFn,
      );
      return c.json(detail, 200);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.post("/api/volunteers/:osmId/reveal", async (c) => {
    const operator = c.get("operator");
    try {
      const revealed = await revealVolunteerPii(
        c.env.DB,
        c.req.param("osmId"),
        operator.email,
        nowFn,
      );
      return c.json(revealed, 200);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.post("/api/volunteers/:osmId/notes", async (c) => {
    const parsed = await parseVolunteerJsonBody(c, "INVALID_NOTE_REQUEST");
    if (!parsed.ok) {
      return parsed.response;
    }

    const operator = c.get("operator");
    try {
      const result = await createTrackingNote(
        c.env.DB,
        c.req.param("osmId"),
        parsed.body,
        operator.email,
        nowFn,
      );
      return c.json(result, 201);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.patch("/api/volunteers/:osmId/notes/:noteId", async (c) => {
    const parsed = await parseVolunteerJsonBody(c, "INVALID_NOTE_REQUEST");
    if (!parsed.ok) {
      return parsed.response;
    }

    const operator = c.get("operator");
    try {
      const result = await updateTrackingNote(
        c.env.DB,
        c.req.param("osmId"),
        c.req.param("noteId"),
        parsed.body,
        operator.email,
        nowFn,
      );
      return c.json(result, 200);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.post("/api/volunteers/:osmId/retirement-reason", async (c) => {
    const parsed = await parseVolunteerJsonBody(c, "INVALID_RETIREMENT_REASON");
    if (!parsed.ok) {
      return parsed.response;
    }

    const operator = c.get("operator");
    try {
      const result = await recordRetirementReason(
        c.env.DB,
        c.req.param("osmId"),
        parsed.body,
        operator.email,
        nowFn,
      );
      return c.json(result, 201);
    } catch (error) {
      return mapVolunteerError(c, error);
    }
  });

  app.post("/api/gate0/probe", async (c) => {
    if (!isGate0ProbeEnabled(c.env)) {
      return jsonApiError(
        c,
        403,
        "GATE0_PROBE_DISABLED",
        "Gate 0 egress probe is restricted to staging and local environments.",
      );
    }

    const username = c.env.THAIPHC_USERNAME?.trim() ?? "";
    const password = c.env.THAIPHC_PASSWORD?.trim() ?? "";
    const clientId = c.env.THAIPHC_CLIENT_ID?.trim() ?? "";
    if (!username || !password || !clientId) {
      return jsonApiError(
        c,
        503,
        "UPSTREAM_CREDENTIALS_NOT_CONFIGURED",
        "ThaiPHC Worker Secrets (username, password, client_id) are not configured for this environment.",
      );
    }

    const operator = c.get("operator");
    const report = await runGate0EgressProbe(thaiPhcGate0Gateway, { username, password, clientId });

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

  app.get("/api/sync/runs", async (c) => {
    const runs = await listSyncRuns(c.env.DB);
    const payload: SyncRunsResponse = { runs };
    return c.json(payload, 200);
  });

  app.get("/api/sync/active", async (c) => {
    const active = await getActiveSyncRun(c.env.DB, nowFn);
    return c.json(active, 200);
  });

  app.post("/api/sync/plan", async (c) => {
    const received = await parseSyncJsonBody(c);
    if (!received.ok) {
      return received.response;
    }

    const operator = c.get("operator");
    try {
      const result = await planManualSync(
        {
          db: c.env.DB,
          gateway: thaiPhcSyncGateway,
          env: c.env,
          operatorEmail: operator.email,
          now: nowFn,
        },
        received.body as PlanSyncRequest,
      );
      return c.json(result, 200);
    } catch (error) {
      return mapSyncEngineError(c, error);
    }
  });

  app.post("/api/sync/:runId/step", async (c) => {
    const runId = c.req.param("runId").trim();
    if (!runId) {
      return jsonApiError(c, 400, "INVALID_RUN_ID", "Run ID is required.");
    }

    const received = await parseSyncJsonBody(c);
    if (!received.ok) {
      return received.response;
    }
    const { resume } = received.body;
    if (resume !== undefined && typeof resume !== "boolean") {
      return jsonApiError(c, 400, "INVALID_SYNC_REQUEST", "resume must be true or false.");
    }

    const operator = c.get("operator");
    try {
      const result = await stepManualSync(
        {
          db: c.env.DB,
          gateway: thaiPhcSyncGateway,
          env: c.env,
          operatorEmail: operator.email,
          now: nowFn,
        },
        runId,
        { resume },
      );
      return c.json(result, 200);
    } catch (error) {
      return mapSyncEngineError(c, error);
    }
  });

  app.post("/api/sync/:runId/pause", async (c) => {
    const runId = c.req.param("runId").trim();
    if (!runId) {
      return jsonApiError(c, 400, "INVALID_RUN_ID", "Run ID is required.");
    }

    const operator = c.get("operator");
    try {
      const result = await pauseManualSync(c.env.DB, runId, operator.email, nowFn);
      return c.json(result, 200);
    } catch (error) {
      return mapSyncEngineError(c, error);
    }
  });

  app.get("/api/sync/:runId/failures", async (c) => {
    const runId = c.req.param("runId").trim();
    if (!runId) {
      return jsonApiError(c, 400, "INVALID_RUN_ID", "Run ID is required.");
    }

    try {
      const result = await listSyncRunFailures(c.env.DB, runId);
      return c.json(result, 200);
    } catch (error) {
      return mapSyncEngineError(c, error);
    }
  });

  app.post("/api/sync/:runId/retry-failed", async (c) => {
    const runId = c.req.param("runId").trim();
    if (!runId) {
      return jsonApiError(c, 400, "INVALID_RUN_ID", "Run ID is required.");
    }

    const operator = c.get("operator");
    try {
      const result = await retryFailedSyncRun(c.env.DB, runId, operator.email, nowFn);
      return c.json(result, 200);
    } catch (error) {
      return mapSyncEngineError(c, error);
    }
  });

  app.all("/api/*", (c) => jsonApiError(c, 404, "NOT_FOUND", "API route not found."));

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
