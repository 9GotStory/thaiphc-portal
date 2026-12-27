import { LogIn, OctagonAlert, RefreshCw } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { describePortalUnknownError, type PortalErrorAlertAdvice } from "../lib/error-messages.ts";
import { useReauthenticate } from "../lib/reauth-context.tsx";

export function ReauthActionButton({ size = "md" }: { size?: "sm" | "md" }) {
  const onReauthenticate = useReauthenticate();
  const sizeClass =
    size === "sm"
      ? "min-h-10 gap-1.5 rounded-lg px-3 py-1.5 text-xs"
      : "min-h-11 gap-1.5 rounded-lg px-3.5 py-2 text-sm";

  return (
    <button
      type="button"
      onClick={onReauthenticate}
      className={`inline-flex shrink-0 items-center bg-primary font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${sizeClass}`}
    >
      <LogIn
        className={size === "sm" ? "h-3.5 w-3.5 shrink-0" : "h-4 w-4 shrink-0"}
        aria-hidden="true"
      />
      <span>เข้าสู่ระบบผ่าน Cloudflare Access อีกครั้ง</span>
    </button>
  );
}

export interface PortalErrorAlertProps {
  /** Pass raw error to compute advice automatically, or supply precomputed `advice`. */
  error?: unknown;
  fallbackMessage?: string;
  advice?: PortalErrorAlertAdvice;
  /** Simple single-line message mode (e.g. export modal, tracking notes, PII reveal). */
  message?: string;
  requiresReauth?: boolean;
  /** Optional heading displayed above localized advice lines. */
  heading?: ReactNode;
  headingAs?: "h1" | "h2" | "p";
  /** Optional reference error code line (e.g. Manual Sync). */
  referenceCode?: string | null;
  alertId?: string;
  variant?: "card" | "banner" | "inline" | "plain";
  className?: string;
  retryLabel?: string;
  retryRef?: Ref<HTMLButtonElement>;
  retryDisabled?: boolean;
  retryShowIcon?: boolean;
  onRetry?: () => void;
}

export function PortalErrorAlert({
  error,
  fallbackMessage,
  advice: providedAdvice,
  message,
  requiresReauth: providedRequiresReauth,
  heading,
  headingAs = "p",
  referenceCode,
  alertId,
  variant = "banner",
  className = "",
  retryLabel = "ลองใหม่อีกครั้ง",
  retryRef,
  retryDisabled = false,
  retryShowIcon = false,
  onRetry,
}: PortalErrorAlertProps) {
  const resolvedAdvice =
    providedAdvice ??
    (error !== undefined ? describePortalUnknownError(error, fallbackMessage) : null);
  const requiresReauth = providedRequiresReauth ?? resolvedAdvice?.requiresReauth ?? false;
  const formattedAdviceLine = resolvedAdvice
    ? [resolvedAdvice.titleTh, resolvedAdvice.guidanceTh].filter(Boolean).join(" — ") +
      (resolvedAdvice.detailMessage ? ` (${resolvedAdvice.detailMessage})` : "")
    : null;
  const buttonSize = variant === "card" ? "md" : "sm";

  if (variant === "plain") {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-critical-fg ${className}`}
      >
        <p id={alertId} role="alert" className="flex min-w-0 flex-1 items-center gap-1.5">
          <OctagonAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="wrap-anywhere">{message ?? formattedAdviceLine}</span>
        </p>
        {requiresReauth || onRetry ? (
          <div className="flex flex-wrap items-center gap-2">
            {requiresReauth ? <ReauthActionButton size="sm" /> : null}
            {onRetry ? (
              <button
                ref={retryRef}
                type="button"
                disabled={retryDisabled}
                onClick={onRetry}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-xs font-medium text-foreground transition-colors duration-150 hover:bg-muted disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {retryShowIcon ? (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : null}
                <span>{retryLabel}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  if (variant === "inline") {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border border-critical-border bg-critical-bg px-3.5 py-2.5 text-xs font-medium text-critical-fg ${className}`}
      >
        <div id={alertId} role="alert" className="flex min-w-0 flex-1 items-start gap-2">
          <OctagonAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <p className="min-w-0 leading-relaxed wrap-anywhere">{message ?? formattedAdviceLine}</p>
        </div>
        {requiresReauth ? <ReauthActionButton size="sm" /> : null}
      </div>
    );
  }

  const HeadingTag = headingAs;
  const isCard = variant === "card";
  const WrapperTag = isCard ? "section" : "div";
  const wrapperClass = isCard
    ? `rounded-xl border border-critical-border bg-critical-bg p-6 shadow-[var(--shadow-card)] ${className}`
    : `rounded-lg border border-critical-border bg-critical-bg p-3.5 ${className}`;

  return (
    <WrapperTag className={wrapperClass}>
      <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div
          id={alertId}
          role="alert"
          className="flex min-w-0 flex-1 items-start gap-2.5 text-critical-fg"
        >
          <OctagonAlert
            className={isCard ? "mt-0.5 h-5 w-5 shrink-0" : "mt-0.5 h-4 w-4 shrink-0"}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1 wrap-anywhere">
            {heading ? (
              <HeadingTag className={isCard ? "text-base font-semibold" : "text-sm font-semibold"}>
                {heading}
              </HeadingTag>
            ) : null}
            {message ? <p className={isCard ? "text-sm" : "text-xs"}>{message}</p> : null}
            {resolvedAdvice ? (
              <>
                <p className={isCard ? "text-sm" : "text-xs"}>{resolvedAdvice.titleTh}</p>
                {resolvedAdvice.guidanceTh ? (
                  <p className="text-xs leading-relaxed">{resolvedAdvice.guidanceTh}</p>
                ) : null}
                {resolvedAdvice.detailMessage ? (
                  <p className="text-xs">{resolvedAdvice.detailMessage}</p>
                ) : null}
              </>
            ) : null}
            {referenceCode ? (
              <p className="font-mono text-xs wrap-anywhere">
                รหัสอ้างอิง: <code>{referenceCode}</code>
              </p>
            ) : null}
          </div>
        </div>
        {requiresReauth || onRetry ? (
          <div className="flex flex-wrap items-center gap-2">
            {requiresReauth ? <ReauthActionButton size={buttonSize} /> : null}
            {onRetry ? (
              <button
                ref={retryRef}
                type="button"
                disabled={retryDisabled}
                onClick={onRetry}
                className={
                  isCard
                    ? "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-critical-border bg-card px-3.5 py-2 text-sm font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                    : "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-critical-border bg-card px-3 py-1.5 text-xs font-medium text-critical-fg transition-colors duration-150 hover:bg-critical-bg disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                }
              >
                {retryShowIcon ? (
                  <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : null}
                <span>{retryLabel}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </WrapperTag>
  );
}
