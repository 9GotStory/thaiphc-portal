export const PORTAL_PATHS = {
  dashboard: "/",
  volunteers: "/volunteers",
  sync: "/sync",
} as const;

export type PortalTabId = keyof typeof PORTAL_PATHS;

export interface PortalHistoryState {
  portalIndex?: number;
  dashboardSyncVisit?: string;
  volunteerProfileVisit?: string;
}

export function readPortalHistoryState(state: unknown = window.history.state): PortalHistoryState {
  return (state as PortalHistoryState | null) ?? {};
}

export function pushPortalHistory(state: Omit<PortalHistoryState, "portalIndex">, path?: string) {
  const { portalIndex = 0 } = readPortalHistoryState();
  window.history.pushState({ ...state, portalIndex: portalIndex + 1 }, "", path);
  return portalIndex + 1;
}

export function readPortalTab(): PortalTabId {
  const pathname = window.location.pathname.replace(/\/$/, "") || "/";
  const tabs = Object.keys(PORTAL_PATHS) as PortalTabId[];
  return tabs.find((tab) => PORTAL_PATHS[tab] === pathname) ?? "dashboard";
}
