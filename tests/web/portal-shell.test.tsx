import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
    onlineManager.setOnline(true);
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("opens a workspace from its URL and navigates by keyboard using page-only URLs", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/volunteers");
    renderApp(createMockPortalApi());

    const list = await screen.findByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ });
    expect(list).toHaveAttribute("aria-current", "page");
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("");

    const sync = screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ });
    sync.focus();
    await user.keyboard("{Enter}");
    expect(sync).toHaveAttribute("aria-current", "page");
    expect(window.location.pathname).toBe("/sync");
    expect(window.location.search).toBe("");
    expect(window.history.state).toEqual({ portalIndex: expect.any(Number) });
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
    expect(screen.getByText("ThaiPHC Portal")).toBeInTheDocument();
    expect(screen.getByText(/จ\.แพร่ 54 \/ อ\.สอง 5406/)).toBeInTheDocument();
    expect(screen.getByText("STAGING")).toBeInTheDocument();

    expect(screen.getByRole("link", { name: /แดชบอร์ดคุณภาพข้อมูล/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ })).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("switches cleanly between the 3 workspace tabs and lets a staging operator run the read-only Gate 0 probe", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi();

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    const syncTab = screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ });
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

    await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
    expect(
      screen.queryByRole("button", { name: /รัน Gate 0 Egress Probe/i }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [401, "MISSING_ACCESS_JWT"],
    [403, "ACCESS_DENIED"],
  ])(
    "shows only the Cloudflare Access notice when /api/me rejects with %s",
    async (status, code) => {
      const api = createMockPortalApi({
        meError: new PortalApiError(
          status,
          code,
          "Authentication via Cloudflare Access is required.",
        ),
      });
      const dashboard = vi.spyOn(api, "getDashboardSummary");
      window.history.replaceState(null, "", "/sync");

      renderApp(api);

      expect(await screen.findByText(/จำเป็นต้องยืนยันตัวตนผ่าน Cloudflare Access/)).toBeInTheDocument();
      expect(screen.getByText(code)).toBeInTheDocument();
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /รัน Gate 0 Egress Probe/ }),
      ).not.toBeInTheDocument();
      expect(dashboard).not.toHaveBeenCalled();
    },
  );

  it("keeps the connection alert when an offline retry fails and opens the requested page once connected", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi();
    const getMe = vi.spyOn(api, "getMe");
    let failAttempt!: (error: Error) => void;
    getMe.mockReturnValueOnce(
      new Promise((_, reject) => {
        failAttempt = reject;
      }),
    );
    getMe.mockRejectedValueOnce(new Error("Synthetic offline retry"));
    const volunteers = vi.spyOn(api, "getVolunteers");
    window.history.replaceState(null, "", "/volunteers");

    renderApp(api);
    expect(screen.getByRole("status")).toHaveTextContent(/กำลังตรวจสอบสิทธิ์/);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    failAttempt(new Error("Synthetic network error"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/ไม่สามารถเชื่อมต่อบริการ/);
    expect(volunteers).not.toHaveBeenCalled();

    onlineManager.setOnline(false);
    await user.click(screen.getByRole("button", { name: /ตรวจสอบสิทธิ์อีกครั้ง/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/ไม่สามารถเชื่อมต่อบริการ/);
    expect(getMe).toHaveBeenCalledTimes(2);

    onlineManager.setOnline(true);
    await user.click(screen.getByRole("button", { name: /ตรวจสอบสิทธิ์อีกครั้ง/ }));
    expect(await screen.findByLabelText("ระดับปัญหา")).toHaveValue("");
    expect(screen.getByRole("link", { name: /ตรวจสอบรายชื่อ อสม\./ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});
