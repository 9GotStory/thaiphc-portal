export const PORTAL_PATHS = {
  dashboard: "/",
  volunteers: "/volunteers",
  sync: "/sync",
} as const;

export type PortalTabId = keyof typeof PORTAL_PATHS;

export function readPortalTab(): PortalTabId {
  const pathname = window.location.pathname.replace(/\/$/, "") || "/";
  const tabs = Object.keys(PORTAL_PATHS) as PortalTabId[];
  return tabs.find((tab) => PORTAL_PATHS[tab] === pathname) ?? "dashboard";
}
