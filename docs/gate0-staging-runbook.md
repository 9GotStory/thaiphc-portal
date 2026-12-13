# Gate 0 — Staging Deployment & Live ThaiPHC Egress Verification Runbook

This runbook guides the `District Operator` / developer through executing **Gate 0** on an isolated Cloudflare Workers **staging** environment before starting Ticket `02`.

> **Safety guarantees enforced by code:**
> - Hardcoded upstream origin: `https://api-thaiphc.hss.moph.go.th`
> - Read-only endpoints only: `POST /api/v1/auth/login/json`, `GET /api/v1/dashboard/assignments?pageSize=1000`, `GET /api/v1/osm/{id}`
> - Redirects disabled (`redirect: "manual"`) — any `3xx` fails immediately with `REDIRECT_REJECTED`
> - Zero PII, tokens, or credentials returned in HTTP responses or stored in `audit_logs`
> - Endpoint `POST /api/gate0/probe` is hard-blocked (`403 GATE0_PROBE_DISABLED`) whenever `APP_ENV=production`

---

## 1. Prerequisites (One-Time Cloudflare Setup)

1. Authenticate Wrangler with your Cloudflare account:
   ```bash
   npx wrangler login
   ```
2. Create the **staging** D1 database and copy its `database_id` into `wrangler.jsonc` under `env.staging.d1_databases[0].database_id`:
   ```bash
   npx wrangler d1 create thaiphc-d1-portal-db-staging
   ```
3. Apply the initial D1 migration (`audit_logs`) to staging:
   ```bash
   npm run db:migrate:staging
   ```
4. Configure Cloudflare Access (Zero Trust -> Access -> Applications -> Add Self-hosted application) protecting the staging Worker domain with Email One-Time PIN for authorized Song district `District Operator` emails.
5. Set the staging Cloudflare Access variables and encrypted ThaiPHC Worker Secrets (never commit credentials):
   ```bash
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN --env staging   # e.g. https://<your-team>.cloudflareaccess.com
   npx wrangler secret put CF_ACCESS_AUD --env staging           # Application Audience (AUD) tag
   npx wrangler secret put THAIPHC_USERNAME --env staging
   npx wrangler secret put THAIPHC_PASSWORD --env staging
   npx wrangler secret put THAIPHC_CLIENT_ID --env staging
   ```

## 2. Deploy Staging Worker

```bash
npm run check
npm run deploy:staging
```

## 3. Execute Gate 0 Verification

1. Open the deployed staging Worker URL (`https://thaiphc-staging.9tk.workers.dev/`) in a browser and sign in via Cloudflare Access Email One-Time PIN.
2. Confirm the top navigation bar displays:
   - `ThaiPHC D1 Portal` + `จ.แพร่ 54 / อ.สอง 5406`
   - `STAGING` environment badge
   - Your authenticated `District Operator` email
3. Verify fail-closed edge auth from a terminal without a JWT (must return `401 MISSING_ACCESS_JWT` or Cloudflare Access redirect):
   ```bash
   curl -i https://thaiphc-staging.9tk.workers.dev/api/me
   ```
4. Navigate to the **ซิงก์ข้อมูล ThaiPHC** tab and click **รัน Gate 0 Egress Probe**.
5. Record the redacted Gate 0 verification evidence (zero PII, tokens, or credentials) in the active GitHub Issue on `9GotStory/thaiphc-portal` (see [docs/agents/issue-tracker.md](./agents/issue-tracker.md)):
   - **GO (`GO_CANDIDATE`):** `login` HTTP 200 (with `expiresInSeconds`), `assignments` HTTP 200 (`inScopeCount > 0`, `outOfScopeCount === 0`), `singleProfile` HTTP 200 (`withinGeographicScope5406 === true`, `hasCoreIdentity === true`), `subrequestCount === 3`, total latency comfortable for 20-item chunking -> **Ticket `02` is unblocked.**
   - **NO-GO (`NO_GO`):** If Cloudflare Workers egress IPs receive `HTTP_403` / WAF challenge, `REDIRECT_REJECTED`, or `NETWORK_ERROR`, **halt before Ticket `02`** and document the status code and latency findings to revisit architecture.
