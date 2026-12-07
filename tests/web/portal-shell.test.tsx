import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SONG_GEOGRAPHIC_SCOPE } from "../../shared/contracts.ts";
import { App } from "../../src/App.tsx";
import { createMockPortalApi } from "../../src/api/mock-portal-api.ts";
import { PortalApiError, type PortalApiClient } from "../../src/api/portal-api-client.ts";

function renderApp(apiClient: PortalApiClient, onReauthenticate?: () => void) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <App apiClient={apiClient} onReauthenticate={onReauthenticate} />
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
    expect(screen.getByRole("link", { name: /สลับบัญชีหรือออกจากระบบ/ })).toHaveAttribute(
      "href",
      "/cdn-cgi/access/logout",
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("switches cleanly between the 3 workspace tabs and lets a staging operator run the read-only Gate 0 probe", async () => {
    const user = userEvent.setup();
    const api = createMockPortalApi();
    const originalProbe = api.runGate0Probe;
    let completeProbe!: () => void;
    vi.spyOn(api, "runGate0Probe").mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        completeProbe = resolve;
      });
      return originalProbe();
    });

    renderApp(api);
    await screen.findByText("officer.song@moph.go.th");

    const syncTab = screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ });
    await user.click(syncTab);
    expect(syncTab).toHaveAttribute("aria-current", "page");

    const gate0 = await screen.findByRole("region", { name: /Gate 0/ });
    const announcement = within(gate0).getByRole("status");
    const runProbeButton = within(gate0).getByRole("button", {
      name: /รัน Gate 0 Egress Probe/i,
    });
    await user.click(runProbeButton);
    expect(announcement).toHaveTextContent("กำลังตรวจสอบการเชื่อมต่อ ThaiPHC");
    expect(runProbeButton).toBeDisabled();
    completeProbe();

    expect(await screen.findByText("GO_CANDIDATE")).toBeInTheDocument();
    expect(announcement).toHaveTextContent("ผลตรวจ Gate 0 GO_CANDIDATE");
    expect(screen.getByText(/1,571/)).toBeInTheDocument();
    expect(screen.getByText(/642 ms/)).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["production", false],
    ["production", true],
    ["staging", false],
    ["local", false],
  ] as const)(
    "hides Gate 0 for %s with gate0ProbeEnabled=%s",
    async (appEnv, gate0ProbeEnabled) => {
      const user = userEvent.setup();
      const api = createMockPortalApi({
        session: {
          operator: {
            email: "prod.officer@moph.go.th",
            authMode: "cloudflare_access",
          },
          environment: {
            appEnv,
            geographicScope: SONG_GEOGRAPHIC_SCOPE,
            gate0ProbeEnabled,
          },
        },
      });

      renderApp(api);
      await screen.findByText("prod.officer@moph.go.th");
      if (appEnv === "production") {
        expect(screen.getByText("PRODUCTION")).toBeInTheDocument();
      }

      await user.click(screen.getByRole("link", { name: /ซิงก์ข้อมูล ThaiPHC/ }));
      expect(
        screen.queryByRole("button", { name: /รัน Gate 0 Egress Probe/i }),
      ).not.toBeInTheDocument();
    },
  );

  it("shows the Cloudflare Access login prompt when /api/me rejects with 401 and triggers top-level re-authentication instead of XHR refetch", async () => {
    const user = userEvent.setup();
    const onReauthenticate = vi.fn();
    const api = createMockPortalApi({
      meError: new PortalApiError(
        401,
        "MISSING_ACCESS_JWT",
        "Authentication via Cloudflare Access is required.",
      ),
    });
    const getMe = vi.spyOn(api, "getMe");
    const dashboard = vi.spyOn(api, "getDashboardSummary");
    window.history.replaceState(null, "", "/sync");

    renderApp(api, onReauthenticate);

    expect(await screen.findByText(/จำเป็นต้องยืนยันตัวตนผ่าน Cloudflare Access/)).toBeInTheDocument();
    expect(screen.getByText("MISSING_ACCESS_JWT")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /รัน Gate 0 Egress Probe/ }),
    ).not.toBeInTheDocument();
    expect(dashboard).not.toHaveBeenCalled();

    const reauthButton = screen.getByRole("button", {
      name: /เข้าสู่ระบบผ่าน Cloudflare Access อีกครั้ง/,
    });
    await user.click(reauthButton);
    expect(onReauthenticate).toHaveBeenCalledOnce();
    expect(getMe).toHaveBeenCalledTimes(1);
  });

  it("shows a distinct 403 access-denied notice with Cloudflare Access account-switch logout link instead of a reload loop", async () => {
    const user = userEvent.setup();
    const onReauthenticate = vi.fn();
    const api = createMockPortalApi({
      meError: new PortalApiError(403, "ACCESS_DENIED", "Access denied for this account."),
    });
    const dashboard = vi.spyOn(api, "getDashboardSummary");
    window.history.replaceState(null, "", "/sync");

    renderApp(api, onReauthenticate);

    expect(await screen.findByText(/บัญชีนี้ยังไม่ได้รับสิทธิ์ผ่าน Cloudflare Access/)).toBeInTheDocument();
    expect(screen.getByText("ACCESS_DENIED")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(dashboard).not.toHaveBeenCalled();

    const switchAccountLink = screen.getByRole("link", {
      name: /สลับบัญชีผ่าน Cloudflare Access/,
    });
    expect(switchAccountLink).toHaveAttribute("href", "/cdn-cgi/access/logout");

    await user.click(screen.getByRole("button", { name: /ตรวจสอบสิทธิ์อีกครั้ง/ }));
    expect(onReauthenticate).toHaveBeenCalledOnce();
  });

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

  it("opens the operational help drawer from TopNavShell, filters the 27 Quality Rules, and restores focus on Escape", async () => {
    const user = userEvent.setup();
    renderApp(createMockPortalApi());
    await screen.findByText("officer.song@moph.go.th");

    const helpTrigger = screen.getByRole("button", { name: "คู่มือใช้งาน" });
    await user.click(helpTrigger);

    const dialog = await screen.findByRole("dialog", {
      name: /คู่มือการใช้งานพอร์ทัลตรวจสอบคุณภาพ อสม\./,
    });
    expect(screen.getAllByRole("banner")).toHaveLength(1);
    expect(dialog).toHaveTextContent("1. ขั้นตอนการตรวจคุณภาพข้อมูลและส่งต่อ รพ.สต.");
    expect(dialog).toHaveTextContent("2. นโยบายคงระเบียนและความเป็นส่วนตัว (PDPA)");
    expect(dialog).toHaveTextContent("3. โหมดซิงก์และคีย์ลัดการทำงาน");
    expect(dialog).toHaveTextContent("4. เกณฑ์ตรวจคุณภาพข้อมูลทั้งหมด (27 เกณฑ์)");
    expect(dialog).toHaveTextContent("Missing in Source");

    const ruleSearch = within(dialog).getByLabelText("ค้นหาเกณฑ์ตรวจคุณภาพ");
    expect(ruleSearch.className).toContain("min-h-11");
    expect(ruleSearch.className).toContain("text-base");
    await user.type(ruleSearch, "รหัสไปรษณีย์");
    expect(within(dialog).getByText("CRITICAL_POSTAL_CODE")).toBeVisible();

    await user.keyboard("{Escape}");
    expect(
      screen.queryByRole("dialog", { name: /คู่มือการใช้งานพอร์ทัลตรวจสอบคุณภาพ อสม\./ }),
    ).not.toBeInTheDocument();
    expect(helpTrigger).toHaveFocus();
  });

  it("routes workspace 401 re-authentication buttons through App's onReauthenticate callback", async () => {
    const user = userEvent.setup();
    const onReauthenticate = vi.fn();
    const api = createMockPortalApi();
    vi.spyOn(api, "getDashboardSummary").mockRejectedValueOnce(
      new PortalApiError(401, "MISSING_ACCESS_JWT", "Session expired."),
    );

    renderApp(api, onReauthenticate);
    expect(await screen.findByRole("alert")).toHaveTextContent(/เซสชัน Cloudflare Access หมดอายุ/);

    await user.click(screen.getByRole("button", { name: /เข้าสู่ระบบผ่าน Cloudflare Access อีกครั้ง/ }));
    expect(onReauthenticate).toHaveBeenCalledOnce();
  });
});
