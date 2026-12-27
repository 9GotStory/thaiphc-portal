import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { OperatorSessionResponse } from "../../shared/contracts.ts";
import { createApp } from "../../worker/app.ts";
import { createJoseAccessJwtVerifier } from "../../worker/auth/access-jwt.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const TEST_TEAM_DOMAIN = "https://song-district.cloudflareaccess.com";
const TEST_AUD = "test-cloudflare-access-aud-5406";

describe("Seam 1 — Cloudflare Access Auth & GET /api/me", () => {
  let d1: LocalD1Harness;
  let privateKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;

  beforeAll(async () => {
    const pair = await generateKeyPair("RS256");
    privateKey = pair.privateKey;
    const publicJwk = await exportJWK(pair.publicKey);
    publicJwk.kid = "test-key-1";
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";
    jwks = createLocalJWKSet({ keys: [publicJwk] });
  });

  beforeEach(async () => {
    d1 = await createLocalD1Harness();
  });

  afterEach(async () => {
    await d1.dispose();
  });

  async function signAccessToken(overrides?: {
    email?: string;
    aud?: string;
    iss?: string;
    expiresIn?: string;
  }): Promise<string> {
    const jwt = new SignJWT({
      email: overrides?.email ?? "somchai.sso@moph.go.th",
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key-1" })
      .setIssuedAt()
      .setIssuer(overrides?.iss ?? TEST_TEAM_DOMAIN)
      .setAudience(overrides?.aud ?? TEST_AUD)
      .setSubject("operator-sub-001")
      .setExpirationTime(overrides?.expiresIn ?? "10m");

    return jwt.sign(privateKey);
  }

  function makeEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
    return {
      DB: d1.db,
      APP_ENV: "production",
      GATE0_PROBE_ENABLED: "false",
      CF_ACCESS_TEAM_DOMAIN: TEST_TEAM_DOMAIN,
      CF_ACCESS_AUD: TEST_AUD,
      ...overrides,
    };
  }

  it("rejects requests without Cf-Access-Jwt-Assertion with 401 fail-closed", async () => {
    const app = createApp({
      verifyAccessJwt: createJoseAccessJwtVerifier(() => jwks),
    });

    const response = await app.fetch(portalRequest("https://portal.example/api/me"), makeEnv());

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("MISSING_ACCESS_JWT");
  });

  it("authenticates a valid RS256 Cf-Access-Jwt-Assertion and returns operator identity and scope", async () => {
    const app = createApp({
      verifyAccessJwt: createJoseAccessJwtVerifier(() => jwks),
    });
    const token = await signAccessToken({ email: "nattapong.sso@moph.go.th" });

    const response = await app.fetch(
      portalRequest("https://portal.example/api/me", {
        headers: { "Cf-Access-Jwt-Assertion": token },
      }),
      makeEnv({ APP_ENV: "staging", GATE0_PROBE_ENABLED: "true" }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as OperatorSessionResponse;
    expect(body).toEqual({
      operator: {
        email: "nattapong.sso@moph.go.th",
        authMode: "cloudflare_access",
      },
      environment: {
        appEnv: "staging",
        geographicScope: {
          provinceCode: "54",
          provinceNameTh: "แพร่",
          districtCode: "5406",
          districtNameTh: "สอง",
        },
        gate0ProbeEnabled: true,
      },
    });
  });

  it("rejects invalid, wrong-audience, or expired JWTs with 403", async () => {
    const app = createApp({
      verifyAccessJwt: createJoseAccessJwtVerifier(() => jwks),
    });
    const wrongAudToken = await signAccessToken({ aud: "wrong-audience" });
    const expiredToken = await signAccessToken({ expiresIn: "-5m" });

    const [wrongAudRes, expiredRes, forgedRes] = await Promise.all([
      app.fetch(
        portalRequest("https://portal.example/api/me", {
          headers: { "Cf-Access-Jwt-Assertion": wrongAudToken },
        }),
        makeEnv(),
      ),
      app.fetch(
        portalRequest("https://portal.example/api/me", {
          headers: { "Cf-Access-Jwt-Assertion": expiredToken },
        }),
        makeEnv(),
      ),
      app.fetch(
        portalRequest("https://portal.example/api/me", {
          headers: { "Cf-Access-Jwt-Assertion": "not.a.valid.jwt" },
        }),
        makeEnv(),
      ),
    ]);

    expect(wrongAudRes.status).toBe(403);
    expect(expiredRes.status).toBe(403);
    expect(forgedRes.status).toBe(403);
  });

  it("fails closed with 403 when Cloudflare Access config is missing in production", async () => {
    const app = createApp({
      verifyAccessJwt: createJoseAccessJwtVerifier(() => jwks),
    });
    const token = await signAccessToken();

    const response = await app.fetch(
      portalRequest("https://portal.example/api/me", {
        headers: { "Cf-Access-Jwt-Assertion": token },
      }),
      makeEnv({ CF_ACCESS_AUD: undefined, CF_ACCESS_TEAM_DOMAIN: undefined }),
    );

    expect(response.status).toBe(403);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("ACCESS_AUTH_NOT_CONFIGURED");
  });

  it("allows guarded local-dev mock identity ONLY on loopback APP_ENV=local without CF Access markers and rejects production/staging/non-local hosts", async () => {
    const app = createApp({
      verifyAccessJwt: createJoseAccessJwtVerifier(() => jwks),
    });

    const localRes = await app.fetch(
      portalRequest("http://127.0.0.1:8787/api/me"),
      makeEnv({
        APP_ENV: "local",
        LOCAL_DEV_AUTH_ENABLED: "true",
        LOCAL_DEV_OPERATOR_EMAIL: "dev.officer@moph.go.th",
        CF_ACCESS_AUD: undefined,
        CF_ACCESS_TEAM_DOMAIN: undefined,
      }),
    );
    expect(localRes.status).toBe(200);
    const localBody = (await localRes.json()) as OperatorSessionResponse;
    expect(localBody.operator).toEqual({
      email: "dev.officer@moph.go.th",
      authMode: "local_dev",
    });

    const [prodOverrideRes, stagingOverrideRes, nonLoopbackRes, cfMarkerRes] = await Promise.all([
      app.fetch(
        portalRequest("http://127.0.0.1:8787/api/me"),
        makeEnv({
          APP_ENV: "production",
          LOCAL_DEV_AUTH_ENABLED: "true",
          LOCAL_DEV_OPERATOR_EMAIL: "dev.officer@moph.go.th",
        }),
      ),
      app.fetch(
        portalRequest("http://127.0.0.1:8787/api/me"),
        makeEnv({
          APP_ENV: "staging",
          LOCAL_DEV_AUTH_ENABLED: "true",
          LOCAL_DEV_OPERATOR_EMAIL: "dev.officer@moph.go.th",
        }),
      ),
      app.fetch(
        portalRequest("https://portal.example/api/me"),
        makeEnv({
          APP_ENV: "local",
          LOCAL_DEV_AUTH_ENABLED: "true",
          LOCAL_DEV_OPERATOR_EMAIL: "dev.officer@moph.go.th",
          CF_ACCESS_AUD: undefined,
          CF_ACCESS_TEAM_DOMAIN: undefined,
        }),
      ),
      app.fetch(
        portalRequest("http://127.0.0.1:8787/api/me"),
        makeEnv({
          APP_ENV: "local",
          LOCAL_DEV_AUTH_ENABLED: "true",
          LOCAL_DEV_OPERATOR_EMAIL: "dev.officer@moph.go.th",
          CF_ACCESS_AUD: TEST_AUD,
        }),
      ),
    ]);

    expect(prodOverrideRes.status).toBe(403);
    expect(((await prodOverrideRes.json()) as { error: { code: string } }).error.code).toBe(
      "LOCAL_DEV_AUTH_FORBIDDEN",
    );
    expect(stagingOverrideRes.status).toBe(403);
    expect(nonLoopbackRes.status).toBe(403);
    expect(cfMarkerRes.status).toBe(403);
  });

  it("applies the initial D1 migration so audit_logs accepts valid records and enforces action_type constraints", async () => {
    const insertResult = await d1.db
      .prepare(
        `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(
        "somchai.sso@moph.go.th",
        "GATE0_PROBE",
        "gate0",
        '{"status":"PASS"}',
        "2026-11-26T09:00:00.000Z",
      )
      .run();

    expect(insertResult.success).toBe(true);

    const row = await d1.db
      .prepare(
        "SELECT actor_email, action_type, target_id, metadata_json FROM audit_logs WHERE id = ?",
      )
      .bind(insertResult.meta.last_row_id)
      .first<{
        actor_email: string;
        action_type: string;
        target_id: string;
        metadata_json: string;
      }>();

    expect(row).toEqual({
      actor_email: "somchai.sso@moph.go.th",
      action_type: "GATE0_PROBE",
      target_id: "gate0",
      metadata_json: '{"status":"PASS"}',
    });

    await expect(
      d1.db
        .prepare(
          `INSERT INTO audit_logs (actor_email, action_type, target_id, metadata_json, created_at_utc)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind("somchai.sso@moph.go.th", "INVALID_ACTION", null, "{}", "2026-11-26T09:00:00.000Z")
        .run(),
    ).rejects.toThrow();
  });
});
