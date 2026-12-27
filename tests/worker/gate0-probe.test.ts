import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Gate0ProbeReport } from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

interface CapturedFetchCall {
  url: string;
  method: string;
  redirect: string | undefined;
  authorization: string | null;
  body: string | null;
}

const SENSITIVE_SENTINELS = [
  "secret-operator-user",
  "super-secret-thaiphc-pass",
  "secret-thaiphc-client-id",
  "eyJhbGciOiJSUzI1NiJ9.fake-access-token",
  "fake-refresh-token-xyz",
  "1540600123456",
  "สมชาย",
  "ใจดี",
  "0891234567",
  "1234567890",
  "osm-uuid-99999",
];

function createHappyThaiPhcFetch(captured: CapturedFetchCall[]): typeof fetch {
  return async (input, init) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers);
    captured.push({
      url,
      method: init?.method ?? "GET",
      redirect: init?.redirect,
      authorization: headers.get("Authorization"),
      body: typeof init?.body === "string" ? init.body : null,
    });

    if (url === "https://api-thaiphc.hss.moph.go.th/api/v1/auth/login/json") {
      return Response.json(
        {
          access_token: "eyJhbGciOiJSUzI1NiJ9.fake-access-token",
          refresh_token: "fake-refresh-token-xyz",
          expires_in: 600,
        },
        { status: 200 },
      );
    }

    if (url.startsWith("https://api-thaiphc.hss.moph.go.th/api/v1/dashboard/assignments?")) {
      return Response.json(
        {
          items: [
            {
              id: "osm-uuid-99999",
              citizen_id: "1540600123456",
              first_name: "สมชาย",
              last_name: "ใจดี",
              province_code: "54",
              district_code: "5406",
              subdistrict_code: "540601",
            },
            {
              id: "osm-uuid-88888",
              citizen_id: "1540600654321",
              first_name: "สมหญิง",
              last_name: "รักดี",
              province_code: "54",
              district_code: "5406",
              subdistrict_code: "540602",
            },
          ],
          pagination: {
            page: 1,
            pageSize: 1000,
            total: 1571,
          },
        },
        { status: 200 },
      );
    }

    if (url === "https://api-thaiphc.hss.moph.go.th/api/v1/osm/osm-uuid-99999") {
      return Response.json(
        {
          id: "osm-uuid-99999",
          citizen_id: "1540600123456",
          first_name: "สมชาย",
          last_name: "ใจดี",
          phone: "0891234567",
          bank_account_number: "1234567890",
          province_id: "54",
          district_id: "5406",
          subdistrict_id: "540601",
          spouse: null,
          children: null,
          official_positions: [],
          special_skills: [],
          club_positions: [],
          trainings: [],
          elearning: { courses: [] },
          brand_new_upstream_flag: true,
        },
        { status: 200 },
      );
    }

    return new Response("Unexpected URL", { status: 404 });
  };
}

describe("Seam 1 — Staging-Only Read-Only Gate 0 Egress Probe (POST /api/gate0/probe)", () => {
  let d1: LocalD1Harness;

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
  });

  afterEach(async () => {
    await d1.dispose();
  });

  const acceptAnyTestJwt = async () => ({
    email: "auditor.song@moph.go.th",
    subject: "sub-auditor-1",
  });

  function makeStagingEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
    return {
      DB: d1.db,
      APP_ENV: "staging",
      GATE0_PROBE_ENABLED: "true",
      CF_ACCESS_TEAM_DOMAIN: "https://song-district.cloudflareaccess.com",
      CF_ACCESS_AUD: "staging-aud-5406",
      THAIPHC_USERNAME: "secret-operator-user",
      THAIPHC_PASSWORD: "super-secret-thaiphc-pass",
      THAIPHC_CLIENT_ID: "secret-thaiphc-client-id",
      ...overrides,
    };
  }

  it("rejects POST /api/gate0/probe in production even if GATE0_PROBE_ENABLED is true", async () => {
    const captured: CapturedFetchCall[] = [];
    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: createHappyThaiPhcFetch(captured),
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv({ APP_ENV: "production", GATE0_PROBE_ENABLED: "true" }),
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("GATE0_PROBE_DISABLED");
    expect(captured).toHaveLength(0);
  });

  it("returns 503 when upstream ThaiPHC Worker Secrets are missing without making outbound calls", async () => {
    const captured: CapturedFetchCall[] = [];
    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: createHappyThaiPhcFetch(captured),
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv({ THAIPHC_USERNAME: "", THAIPHC_PASSWORD: "" }),
    );

    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UPSTREAM_CREDENTIALS_NOT_CONFIGURED");
    expect(captured).toHaveLength(0);
  });

  it("runs login, assignments (pageSize=1000), and single osm/{id} against hardcoded origin with redirect:manual, zero PII/credentials echoed, and logs to D1 audit_logs", async () => {
    const captured: CapturedFetchCall[] = [];
    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: createHappyThaiPhcFetch(captured),
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv(),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const rawText = await response.text();
    for (const sensitive of SENSITIVE_SENTINELS) {
      expect(rawText).not.toContain(sensitive);
    }

    const report = JSON.parse(rawText) as Gate0ProbeReport;
    expect(report.overallStatus).toBe("PASS");
    expect(report.goNoGoRecommendation).toBe("GO_CANDIDATE");
    expect(report.upstreamOrigin).toBe("https://api-thaiphc.hss.moph.go.th");
    expect(report.readOnlyEnforced).toBe(true);
    expect(report.redirectsDisabled).toBe(true);
    expect(report.subrequestCount).toBe(3);

    expect(report.steps.login.ok).toBe(true);
    expect(report.steps.login.httpStatus).toBe(200);
    expect(report.steps.login.hasAccessToken).toBe(true);
    expect(report.steps.login.hasRefreshToken).toBe(true);
    expect(report.steps.login.expiresInSeconds).toBe(600);

    expect(report.steps.assignments.ok).toBe(true);
    expect(report.steps.assignments.returnedCount).toBe(2);
    expect(report.steps.assignments.reportedTotal).toBe(1571);
    expect(report.steps.assignments.inScopeCount).toBe(2);
    expect(report.steps.assignments.outOfScopeCount).toBe(0);
    expect(report.steps.assignments.sampleProfileAvailable).toBe(true);

    expect(report.steps.singleProfile.ok).toBe(true);
    expect(report.steps.singleProfile.schemaChecks).toEqual({
      hasCoreIdentity: true,
      withinGeographicScope5406: true,
      hasSpouseField: true,
      hasChildrenField: true,
      hasOfficialPositionsField: true,
      hasSpecialSkillsField: true,
      hasClubPositionsField: true,
      hasTrainingsField: true,
      hasElearningField: true,
      unexpectedTopLevelKeys: ["brand_new_upstream_flag"],
    });

    // Verify all 3 external calls targeted hardcoded origin with redirect: "manual"
    expect(captured).toHaveLength(3);
    expect(captured[0]?.method).toBe("POST");
    expect(captured[0]?.url).toBe("https://api-thaiphc.hss.moph.go.th/api/v1/auth/login/json");
    expect(captured[0]?.redirect).toBe("manual");
    expect(JSON.parse(captured[0]?.body ?? "{}")).toEqual({
      username: "secret-operator-user",
      password: "super-secret-thaiphc-pass",
      client_id: "secret-thaiphc-client-id",
    });

    expect(captured[1]?.method).toBe("GET");
    expect(captured[1]?.url).toContain(
      "https://api-thaiphc.hss.moph.go.th/api/v1/dashboard/assignments?",
    );
    expect(captured[1]?.url).toContain("provinceCode=54");
    expect(captured[1]?.url).toContain("districtCode=5406");
    expect(captured[1]?.url).toContain("pageSize=1000");
    expect(captured[1]?.redirect).toBe("manual");
    expect(captured[1]?.authorization).toBe("Bearer eyJhbGciOiJSUzI1NiJ9.fake-access-token");

    expect(captured[2]?.method).toBe("GET");
    expect(captured[2]?.url).toBe("https://api-thaiphc.hss.moph.go.th/api/v1/osm/osm-uuid-99999");
    expect(captured[2]?.redirect).toBe("manual");

    // Verify D1 audit_logs captured the probe cleanly with zero sensitive data
    const auditRow = await d1.db
      .prepare("SELECT actor_email, action_type, target_id, metadata_json FROM audit_logs")
      .first<{
        actor_email: string;
        action_type: string;
        target_id: string | null;
        metadata_json: string;
      }>();

    expect(auditRow?.actor_email).toBe("auditor.song@moph.go.th");
    expect(auditRow?.action_type).toBe("GATE0_PROBE");
    expect(auditRow?.target_id).toBe("gate0");
    for (const sensitive of SENSITIVE_SENTINELS) {
      expect(auditRow?.metadata_json ?? "").not.toContain(sensitive);
    }
  });

  it("rejects upstream HTTP redirects immediately with REDIRECT_REJECTED and NO_GO", async () => {
    const redirectFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "https://evil.example/steal" },
      });

    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: redirectFetch,
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv(),
    );

    expect(response.status).toBe(200);
    const report = (await response.json()) as Gate0ProbeReport;
    expect(report.overallStatus).toBe("FAIL");
    expect(report.goNoGoRecommendation).toBe("NO_GO");
    expect(report.steps.login.ok).toBe(false);
    expect(report.steps.login.httpStatus).toBe(302);
    expect(report.steps.login.errorCode).toBe("REDIRECT_REJECTED");
    expect(report.subrequestCount).toBe(1);
  });

  it("reports WAF/HTTP 403 failures cleanly as NO_GO without leaking credentials", async () => {
    const wafBlockedFetch: typeof fetch = async () =>
      new Response("<html>Cloudflare / WAF Challenge</html>", {
        status: 403,
        headers: { "Content-Type": "text/html" },
      });

    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: wafBlockedFetch,
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv(),
    );

    expect(response.status).toBe(200);
    const rawText = await response.text();
    for (const sensitive of SENSITIVE_SENTINELS) {
      expect(rawText).not.toContain(sensitive);
    }

    const report = JSON.parse(rawText) as Gate0ProbeReport;
    expect(report.overallStatus).toBe("FAIL");
    expect(report.goNoGoRecommendation).toBe("NO_GO");
    expect(report.steps.login.httpStatus).toBe(403);
    expect(report.steps.login.errorCode).toBe("HTTP_403");
  });

  it("flags out-of-scope records outside Geographic Scope (54 / 5406) as SCOPE_VIOLATION and NO_GO", async () => {
    const outOfScopeFetch: typeof fetch = async (input) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/api/v1/auth/login/json")) {
        return Response.json({ access_token: "tok", refresh_token: "ref", expires_in: 600 });
      }
      if (url.includes("/api/v1/dashboard/assignments")) {
        return Response.json({
          items: [
            {
              id: "outside-1",
              province_code: "54",
              district_code: "5401",
            },
          ],
          pagination: { total: 1 },
        });
      }
      return new Response("Unexpected", { status: 404 });
    };

    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: outOfScopeFetch,
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv(),
    );

    expect(response.status).toBe(200);
    const report = (await response.json()) as Gate0ProbeReport;
    expect(report.overallStatus).toBe("FAIL");
    expect(report.goNoGoRecommendation).toBe("NO_GO");
    expect(report.steps.assignments.outOfScopeCount).toBe(1);
    expect(report.steps.assignments.errorCode).toBe("SCOPE_VIOLATION");
  });

  it("still returns GO_CANDIDATE when the sampled migrated volunteer has an empty first_name value", async () => {
    const missingNameFetch: typeof fetch = async (input) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith("/api/v1/auth/login/json")) {
        return Response.json({ access_token: "tok", refresh_token: "ref", expires_in: 600 });
      }
      if (url.includes("/api/v1/dashboard/assignments")) {
        return Response.json({
          items: [{ id: "migrated-empty-name", province_code: "54", district_code: "5406" }],
          pagination: { total: 1 },
        });
      }
      if (url.endsWith("/api/v1/osm/migrated-empty-name")) {
        return Response.json({
          id: "migrated-empty-name",
          citizen_id: "",
          first_name: "",
          province_id: "54",
          district_id: "5406",
          spouse: null,
          children: null,
          official_positions: [],
          special_skills: [],
          club_positions: [],
          trainings: [],
          elearning: {},
        });
      }
      return new Response("Unexpected", { status: 404 });
    };

    const app = createApp({
      verifyAccessJwt: acceptAnyTestJwt,
      thaiPhcFetch: missingNameFetch,
    });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/gate0/probe", {
        method: "POST",
        headers: { "Cf-Access-Jwt-Assertion": "valid-jwt" },
      }),
      makeStagingEnv(),
    );

    expect(response.status).toBe(200);
    const report = (await response.json()) as Gate0ProbeReport;
    expect(report.overallStatus).toBe("PASS");
    expect(report.goNoGoRecommendation).toBe("GO_CANDIDATE");
    expect(report.steps.singleProfile.schemaChecks?.hasCoreIdentity).toBe(true);
  });
});
