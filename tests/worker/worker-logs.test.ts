import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../../worker/app.ts";
import { createJoseAccessJwtVerifier } from "../../worker/auth/access-jwt.ts";
import type { WorkerEnv } from "../../worker/env.ts";
import { portalRequest } from "./helpers/portal-request.ts";
import { createLocalD1Harness, type LocalD1Harness } from "./helpers/test-d1.ts";

const TEAM_DOMAIN = "https://song-district.cloudflareaccess.com";
const AUD = "test-cloudflare-access-aud-5406";
const OPERATOR = "somchai.sso@moph.go.th";
const CITIZEN_ID = "1540600000011";
const FULL_NAME = "ทดสอบ ระบบ";
const API_URL = `https://portal.example/api/volunteers?q=${encodeURIComponent(FULL_NAME)}`;

const CONSOLE_METHODS = ["debug", "error", "info", "log", "trace", "warn"] as const;

interface TokenOptions {
  email?: string;
  aud?: string;
  iss?: string;
  expiresIn?: string;
  notBefore?: string;
  kid?: string | null;
  key?: CryptoKey;
}

describe("Seam 1 — what the Worker writes to Workers Logs", () => {
  let d1: LocalD1Harness;
  let trustedKey: CryptoKey;
  let otherKey: CryptoKey;
  let jwks: ReturnType<typeof createLocalJWKSet>;
  let logged: { level: string; args: unknown[] }[];

  // One database for the whole file: no test here changes it.
  beforeAll(async () => {
    d1 = await createLocalD1Harness();
    const trusted = await generateKeyPair("RS256");
    trustedKey = trusted.privateKey;
    otherKey = (await generateKeyPair("RS256")).privateKey;
    // Cloudflare Access publishes two keys at a time, because it rotates them.
    const next = await generateKeyPair("RS256");
    jwks = createLocalJWKSet({
      keys: [
        { ...(await exportJWK(trusted.publicKey)), kid: "test-key-1", alg: "RS256", use: "sig" },
        { ...(await exportJWK(next.publicKey)), kid: "test-key-2", alg: "RS256", use: "sig" },
      ],
    });
  });

  afterAll(async () => {
    await d1.dispose();
  });

  beforeEach(() => {
    logged = [];
    for (const level of CONSOLE_METHODS) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push({ level, args });
      });
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function makeEnv(overrides?: Partial<WorkerEnv>): WorkerEnv {
    return {
      DB: d1.db,
      APP_ENV: "production",
      CF_ACCESS_TEAM_DOMAIN: TEAM_DOMAIN,
      CF_ACCESS_AUD: AUD,
      ...overrides,
    };
  }

  function signToken(options: TokenOptions = {}): Promise<string> {
    const kid = options.kid === undefined ? "test-key-1" : options.kid;
    const jwt = new SignJWT({ email: options.email ?? OPERATOR })
      .setProtectedHeader({ alg: "RS256", ...(kid === null ? {} : { kid }) })
      .setIssuedAt()
      .setIssuer(options.iss ?? TEAM_DOMAIN)
      .setAudience(options.aud ?? AUD)
      .setSubject("operator-sub-001")
      .setExpirationTime(options.expiresIn ?? "10m");
    if (options.notBefore) {
      jwt.setNotBefore(options.notBefore);
    }
    return jwt.sign(options.key ?? trustedKey);
  }

  function send(
    token: string | null,
    env = makeEnv(),
    verifyAccessJwt = createJoseAccessJwtVerifier(() => jwks),
  ) {
    const headers: Record<string, string> = token ? { "Cf-Access-Jwt-Assertion": token } : {};
    return createApp({ verifyAccessJwt }).fetch(portalRequest(API_URL, { headers }), env);
  }

  function expectOnlyRefusal(reason: string): void {
    // The exact match also proves that the entry holds no token, email, URL or address.
    expect(logged).toEqual([{ level: "warn", args: [{ event: "SIGN_IN_REFUSED", reason }] }]);
  }

  it.each<[string, string, TokenOptions]>([
    ["has expired", "ACCESS_JWT_EXPIRED", { expiresIn: "-5m" }],
    ["is for another application", "ACCESS_JWT_WRONG_AUDIENCE", { aud: "another-application" }],
    [
      "names another team",
      "ACCESS_JWT_WRONG_ISSUER",
      { iss: "https://other.cloudflareaccess.com" },
    ],
    ["uses a key that the team does not publish", "ACCESS_JWT_UNKNOWN_KEY", { kid: "other-key" }],
    ["names no key", "ACCESS_JWT_UNKNOWN_KEY", { kid: null }],
    ["has no valid email", "ACCESS_JWT_WITHOUT_EMAIL", { email: "not-an-email" }],
    ["is not valid yet", "ACCESS_JWT_INVALID", { notBefore: "5m" }],
  ])("logs one reason when the token %s", async (_label, reason, options) => {
    const response = await send(await signToken(options));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_ACCESS_JWT" } });
    expectOnlyRefusal(reason);
  });

  it("logs one reason when the token was signed by someone else", async () => {
    expect((await send(await signToken({ key: otherKey }))).status).toBe(403);
    expectOnlyRefusal("ACCESS_JWT_BAD_SIGNATURE");
  });

  it("logs one reason when the token uses a signature method that Access does not", async () => {
    const token = await new SignJWT({ email: OPERATOR })
      .setProtectedHeader({ alg: "HS256", kid: "test-key-1" })
      .sign(new Uint8Array(32));
    expect((await send(token)).status).toBe(403);
    expectOnlyRefusal("ACCESS_JWT_BAD_SIGNATURE");
  });

  it.each(["not-a-token", "not.a.token", `${CITIZEN_ID}.${OPERATOR}.x`])(
    "logs one reason and none of the content when the token is malformed (%s)",
    async (token) => {
      expect((await send(token)).status).toBe(403);
      expectOnlyRefusal("ACCESS_JWT_MALFORMED");
    },
  );

  it("logs one reason when no token was sent", async () => {
    expect((await send(null)).status).toBe(401);
    expectOnlyRefusal("ACCESS_JWT_MISSING");
  });

  it.each<[string, () => Promise<Response>]>([
    ["cannot be reached", () => Promise.reject(new TypeError(`fetch failed for ${OPERATOR}`))],
    ["answer with an error", async () => new Response("unavailable", { status: 503 })],
    ["are not JSON", async () => new Response("<html>")],
    ["are not a key set", async () => Response.json({ keys: "none" })],
    ["time out", () => Promise.reject(new DOMException("too slow", "TimeoutError"))],
  ])("tells a key problem from a bad token when the team's keys %s", async (_label, fetchKeys) => {
    vi.stubGlobal("fetch", fetchKeys);

    const response = await send(await signToken(), makeEnv(), createJoseAccessJwtVerifier());

    expect(response.status).toBe(403);
    expectOnlyRefusal("ACCESS_KEYS_UNAVAILABLE");
  });

  it.each<[string, string, Partial<WorkerEnv>]>([
    ["the audience is not set", "ACCESS_CONFIG_MISSING", { CF_ACCESS_AUD: undefined }],
    ["the team domain is not set", "ACCESS_CONFIG_MISSING", { CF_ACCESS_TEAM_DOMAIN: " " }],
    [
      "the team domain is not HTTPS",
      "ACCESS_CONFIG_INVALID",
      { CF_ACCESS_TEAM_DOMAIN: "http://song-district.cloudflareaccess.com" },
    ],
    [
      "local sign-in is switched on outside local development",
      "LOCAL_DEV_AUTH_FORBIDDEN",
      { LOCAL_DEV_AUTH_ENABLED: "true", LOCAL_DEV_OPERATOR_EMAIL: OPERATOR },
    ],
  ])("logs one reason when %s", async (_label, reason, overrides) => {
    expect((await send(await signToken(), makeEnv(overrides))).status).toBe(403);
    expectOnlyRefusal(reason);
  });

  it("logs one reason when local sign-in has no valid email", async () => {
    const env = {
      DB: d1.db,
      APP_ENV: "local",
      LOCAL_DEV_AUTH_ENABLED: "true",
      LOCAL_DEV_OPERATOR_EMAIL: "nobody",
    };
    const response = await createApp().fetch(portalRequest("http://127.0.0.1/api/me"), env);

    expect(response.status).toBe(403);
    expectOnlyRefusal("LOCAL_DEV_AUTH_INVALID_CONFIG");
  });

  it("logs nothing for an accepted sign-in, and adds no audit row for a refused one", async () => {
    await send(null);
    const accepted = await send(await signToken());

    expect(accepted.status).toBe(200);
    expectOnlyRefusal("ACCESS_JWT_MISSING");
    const row = await d1.db
      .prepare("SELECT COUNT(*) AS cnt FROM audit_logs")
      .first<{ cnt: number }>();
    expect(row?.cnt).toBe(0);
  });

  it("logs an unexpected error without its message, which can quote personal data", async () => {
    const DB = {
      prepare: () => {
        throw new TypeError(`Unexpected value "${FULL_NAME}\n    at ${CITIZEN_ID}:1:1"`);
      },
    } as unknown as WorkerEnv["DB"];

    const response = await send(await signToken(), makeEnv({ DB }));

    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Internal Server Error");
    expect(logged).toEqual([
      {
        level: "error",
        args: [
          {
            event: "UNEXPECTED_ERROR",
            errorName: "TypeError",
            stack: expect.stringContaining("volunteer-list.ts"),
          },
        ],
      },
    ]);
    const output = JSON.stringify(logged);
    for (const personal of [FULL_NAME, CITIZEN_ID, OPERATOR, encodeURIComponent(FULL_NAME)]) {
      expect(output).not.toContain(personal);
    }
  });
});
