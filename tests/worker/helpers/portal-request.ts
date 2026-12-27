/**
 * Builds a request the way a browser sends it from the portal's own pages.
 * Browsers set `Sec-Fetch-Site` themselves, and page scripts cannot change it.
 */
export function portalRequest(url: string, init?: RequestInit): Request {
  const headers = new Headers(init?.headers);
  headers.set("Sec-Fetch-Site", "same-origin");
  return new Request(url, { ...init, headers });
}
