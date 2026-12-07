import {
  CircleHelp,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import type { OperatorSessionResponse } from "../../shared/contracts.ts";
import { PORTAL_PATHS, type PortalTabId } from "../lib/portal-routes.ts";

interface NavItem {
  id: PortalTabId;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "แดชบอร์ดคุณภาพข้อมูล", icon: LayoutDashboard },
  { id: "volunteers", label: "ตรวจสอบรายชื่อ อสม.", icon: Users },
  { id: "sync", label: "ซิงก์ข้อมูล ThaiPHC", icon: RefreshCw },
];

interface TopNavShellProps {
  session: OperatorSessionResponse;
  activeTab: PortalTabId;
  onSelectTab: (tab: PortalTabId) => void;
  onOpenHelp?: (trigger: HTMLElement | null) => void;
  onBeforeLogout?: (trigger: HTMLElement | null) => boolean;
}

function getEnvBadgeStyles(appEnv: OperatorSessionResponse["environment"]["appEnv"]): {
  label: string;
  className: string;
} {
  if (appEnv === "staging") {
    return {
      label: "STAGING",
      className: "bg-warning-bg text-warning-fg border-warning-border",
    };
  }
  if (appEnv === "local") {
    return {
      label: "LOCAL",
      className: "bg-info-bg text-info-fg border-info-border",
    };
  }
  return {
    label: "PRODUCTION",
    className: "bg-muted text-muted-foreground border-border",
  };
}

export function TopNavShell({
  session,
  activeTab,
  onSelectTab,
  onOpenHelp,
  onBeforeLogout,
}: TopNavShellProps) {
  const scope = session.environment.geographicScope;
  const envBadge = getEnvBadgeStyles(session.environment.appEnv);

  return (
    <header className="sticky top-0 z-30 border-b border-primary/20 bg-card shadow-[var(--shadow-card)]">
      <div className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-4 py-2 sm:gap-x-3 sm:px-6 lg:min-h-[calc(var(--header-height)-1px)] lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:py-0">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold tracking-tight text-primary-hover sm:text-base">
              ThaiPHC Portal
            </span>
            <span className="block text-xs font-medium text-muted-foreground">
              จ.{scope.provinceNameTh} {scope.provinceCode} / อ.{scope.districtNameTh}{" "}
              {scope.districtCode}
            </span>
          </div>
        </div>

        <nav
          aria-label="เมนูหลัก"
          className="col-span-full row-start-2 grid grid-cols-3 gap-2 rounded-xl bg-primary-soft p-1 lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:flex lg:justify-self-center"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <a
                key={item.id}
                href={PORTAL_PATHS[item.id]}
                aria-current={isActive ? "page" : undefined}
                onClick={(event) => {
                  if (
                    event.button !== 0 ||
                    event.metaKey ||
                    event.ctrlKey ||
                    event.shiftKey ||
                    event.altKey
                  ) {
                    return;
                  }
                  event.preventDefault();
                  onSelectTab(item.id);
                }}
                className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-center text-xs leading-tight font-medium transition-colors duration-150 sm:flex-row sm:px-3 sm:text-sm motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none ${
                  isActive
                    ? "bg-primary-hover text-primary-foreground"
                    : "text-primary-hover hover:bg-card"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </a>
            );
          })}
        </nav>

        <div className="col-start-2 row-start-1 flex min-w-0 max-w-full items-center justify-self-end gap-2 lg:col-start-3">
          {onOpenHelp ? (
            <button
              type="button"
              onClick={(event) => onOpenHelp(event.currentTarget)}
              aria-label="คู่มือใช้งาน"
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <CircleHelp className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="hidden sm:inline">คู่มือใช้งาน</span>
            </button>
          ) : null}
          <span
            className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${envBadge.className}`}
          >
            {envBadge.label}
          </span>
          <div
            title={`District Operator (${session.operator.authMode})`}
            className="hidden min-w-0 items-center gap-1.5 rounded-md border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground sm:inline-flex"
          >
            <UserCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="max-w-[140px] truncate font-mono sm:max-w-[220px]">
              {session.operator.email}
            </span>
          </div>
          <a
            href="/cdn-cgi/access/logout"
            aria-label="สลับบัญชีหรือออกจากระบบ"
            title="สลับบัญชี / ออกจากระบบ (Cloudflare Access)"
            onClick={(event) => {
              if (onBeforeLogout && !onBeforeLogout(event.currentTarget)) {
                event.preventDefault();
              }
            }}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-md border border-input bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="hidden xl:inline">สลับบัญชี</span>
          </a>
        </div>
      </div>
    </header>
  );
}
