import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { unstable_getMiniflareWorkerOptions as getMiniflareWorkerOptions } from "wrangler";

const PORTAL_URL = "https://portal.example";

function readPolicy(response: { headers: { get(name: string): string | null } }) {
  const header = response.headers.get("content-security-policy") ?? "";
  return Object.fromEntries(
    header.split(";").map((directive) => {
      const [name = "", ...sources] = directive.trim().split(/\s+/);
      return [name, sources];
    }),
  );
}

/** The real build and the `assets` settings from `wrangler.jsonc`, served as Cloudflare serves them. */
describe("Seam 1 — security headers on the portal pages", () => {
  let outDir: string;
  let mf: Miniflare;

  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), "portal-page-headers-"));
    // Vitest sets NODE_ENV to "test", which would give a development build.
    vi.stubEnv("NODE_ENV", "production");
    await build({ logLevel: "silent", build: { outDir } });
    vi.unstubAllEnvs();

    const { assets, compatibilityDate } = getMiniflareWorkerOptions("wrangler.jsonc").workerOptions;
    if (!assets) {
      throw new Error("wrangler.jsonc sets no static assets.");
    }
    mf = new Miniflare({
      modules: true,
      script: "export default { fetch() { return new Response('from the Worker'); } }",
      compatibilityDate,
      assets: { ...assets, directory: outDir },
    });
  }, 60_000);

  afterAll(async () => {
    await mf?.dispose();
    rmSync(outDir, { recursive: true, force: true });
  });

  const openPage = (path: string) =>
    mf.dispatchFetch(`${PORTAL_URL}${path}`, { headers: { "Sec-Fetch-Mode": "navigate" } });

  it.each(["/", "/volunteers", "/sync", "/no-such-page"])(
    "protects %s with every header",
    async (path) => {
      const response = await openPage(path);

      expect(response.status).toBe(200);
      expect(await response.text()).toContain('<div id="root">');
      expect(readPolicy(response)["frame-ancestors"]).toEqual(["'none'"]);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("referrer-policy")).toBe("same-origin");
      expect(response.headers.get("strict-transport-security")).toBe("max-age=31536000");
    },
  );

  it("allows only what the portal loads", async () => {
    expect(readPolicy(await openPage("/"))).toEqual({
      "default-src": ["'none'"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "https://fonts.googleapis.com"],
      "font-src": ["https://fonts.gstatic.com"],
      "img-src": ["'self'"],
      "connect-src": ["'self'"],
      // write-excel-file compresses a large workbook in a worker made from a blob.
      "worker-src": ["blob:"],
      "base-uri": ["'none'"],
      "form-action": ["'none'"],
      "frame-ancestors": ["'none'"],
    });
  });

  it("protects the built scripts and styles too", async () => {
    const page = await (await openPage("/")).text();
    const assetPaths = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(
      ([, path]) => path,
    );
    expect(assetPaths).toHaveLength(2);

    for (const path of assetPaths) {
      const response = await mf.dispatchFetch(`${PORTAL_URL}${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/^text\/(javascript|css)/);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      await response.arrayBuffer();
    }
  });
});
