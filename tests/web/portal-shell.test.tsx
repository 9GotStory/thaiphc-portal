import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SONG_GEOGRAPHIC_SCOPE } from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import { createMockPortalApi } from "../../src/api/mock-portal-api.ts";
import { PortalApiError, type PortalApiClient } from "../../src/api/portal-api-client.ts";

function renderApp(apiClient: PortalApiClient) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App apiClient={apiClient} />
    </QueryClientProvider>,
  );
}

describe("Seam 2 — React Portal Shell via PortalApiClient (MockPortalApi)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn(() => {
      throw new Error("Seam 2 tests must never invoke live network fetch()");
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders the sticky top navigation shell with Geographic Scope (54 / 5406), 3 primary tabs, and authenticated District Operator email", async () => {
    const api = createMockPortalApi({
      session: {
        operator: {
          email: "nattapong.sso@moph.go.th",
          authMode: "cloudflare_access",
        },
        environment: {
          appEnv: "staging",
          geographicScope: SONG_GEOGRAPHIC_SCOPE,
          gate0ProbeEnabled: true,
        },
      },
    });

    renderApp(api);

    expect(await screen.findByText("nattapong.sso@moph.go.th")).toBeInTheDocument();
    expect(screen.getByText("ThaiPHC D1 Portal")).toBeInTheDocument();
    expect(screen.getByText(/จ\.แพร่ 54 \/ อ\.สอง 5406/)).toBeInTheDocument();
    expect(screen.getByText("STAGING")).toBeInTheDocument();

    expect(screen.getByRole("button", { name: /แดชบอร์ดคุณภาพข้อมูล/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ตรวจสอบรายชื่อ อสม\./ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ })).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("switches cleanly between the 3 workspace tabs and lets a staging operator run the read-only Gate 0 probe", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi();

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    const syncTab = screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ });
    await user.click(syncTab);
    expect(syncTab).toHaveAttribute("aria-current", "page");

    const runProbeButton = await screen.findByRole("button", {
      name: /รัน Gate 0 Egress Probe/i,
    });
    await user.click(runProbeButton);

    expect(await screen.findByText("GO_CANDIDATE")).toBeInTheDocument();
    expect(screen.getByText(/1,571/)).toBeInTheDocument();
    expect(screen.getByText(/642 ms/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("hides the staging Gate 0 probe panel in production mode", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi({
      session: {
        operator: {
          email: "prod.officer@moph.go.th",
          authMode: "cloudflare_access",
        },
        environment: {
          appEnv: "production",
          geographicScope: SONG_GEOGRAPHIC_SCOPE,
          gate0ProbeEnabled: false,
        },
      },
    });

    renderApp(api);
    await screen.findByText("prod.officer@moph.go.th");

    await user.click(screen.getByRole("button", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
    expect(
      screen.queryByRole("button", { name: /รัน Gate 0 Egress Probe/i }),
    ).not.toBeInTheDocument();
  });

  it("shows a fail-closed Cloudflare Access notice when /api/me rejects with 401", async () => {
    const api = createMockPortalApi({
      meError: new PortalApiError(
        401,
        "MISSING_ACCESS_JWT",
        "Authentication via Cloudflare Access is required.",
      ),
    });

    renderApp(api);

    expect(await screen.findByText(/จำเป็นต้องยืนยันตัวตนผ่าน Cloudflare Access/)).toBeInTheDocument();
    expect(screen.getByText("MISSING_ACCESS_JWT")).toBeInTheDocument();
  });
});
