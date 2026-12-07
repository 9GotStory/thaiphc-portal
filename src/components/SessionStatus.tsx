import { LogIn, LogOut, OctagonAlert, RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { PortalApiError } from "../api/portal-api-client.ts";
import { describePortalError } from "../lib/error-messages.ts";

interface SessionStatusProps {
  error: Error | null;
  isChecking: boolean;
  onRetry: () => void;
  onReauthenticate?: () => void;
}

export function SessionStatus({
  error,
  isChecking,
  onRetry,
  onReauthenticate = () => window.location.reload(),
}: SessionStatusProps) {
  const isUnauthenticated = error instanceof PortalApiError && error.status === 401;
  const isForbidden = error instanceof PortalApiError && error.status === 403;
  const isAccessDenied = isUnauthenticated || isForbidden;
  const errorCode = error instanceof PortalApiError ? error.code : "SESSION_ERROR";
  const advice = describePortalError(errorCode, error?.message);
  const Icon = isChecking ? RefreshCw : isAccessDenied ? ShieldAlert : OctagonAlert;

  return (
    <main className="grid min-h-screen place-items-center bg-primary-soft p-4 sm:p-6">
      <section className="w-full max-w-md rounded-2xl border border-primary/25 bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
        <div className="mb-5 flex items-center gap-2.5 border-b border-border pb-4">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <p className="text-sm font-semibold text-foreground">ThaiPHC Portal</p>
            <p className="text-xs text-muted-foreground">
              ระบบตรวจคุณภาพข้อมูล อสม. · จ.แพร่ (54) / อ.สอง (5406)
            </p>
          </div>
        </div>
        <div className="space-y-3" role={isChecking ? "status" : "alert"}>
          <span className="grid size-12 place-items-center rounded-xl bg-primary-soft text-primary-hover">
            <Icon
              className={`size-6 ${isChecking ? "animate-spin motion-reduce:animate-none" : ""}`}
              aria-hidden="true"
            />
          </span>
          <h1 className="text-xl font-semibold text-foreground">
            {isChecking
              ? "กำลังตรวจสอบสิทธิ์"
              : isForbidden
                ? "บัญชีนี้ยังไม่ได้รับสิทธิ์ผ่าน Cloudflare Access"
                : isUnauthenticated
                  ? "จำเป็นต้องยืนยันตัวตนผ่าน Cloudflare Access"
                  : "ไม่สามารถเชื่อมต่อบริการของพอร์ทัลได้"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {isChecking
              ? "รอการยืนยันสิทธิ์จาก Cloudflare Access"
              : isForbidden
                ? "บัญชีอีเมลที่เข้าสู่ระบบอาจยังไม่ได้รับอนุญาตเป็นเจ้าหน้าที่ สสอ. (District Operator) กรุณาสลับบัญชีอีเมลหรือติดต่อผู้ดูแลระบบ สสอ.สอง"
                : isUnauthenticated
                  ? "เซสชัน Cloudflare Access หมดอายุ กรุณาเข้าสู่ระบบใหม่ด้วยบัญชีเจ้าหน้าที่ สสอ. (District Operator) เพื่อรับรหัส Email OTP"
                  : advice.guidanceTh}
          </p>
          {isChecking ? null : (
            <p className="text-xs break-words text-muted-foreground">
              รหัสอ้างอิง: <code className="font-mono">{errorCode}</code>
            </p>
          )}
        </div>
        {error ? (
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            {isForbidden ? (
              <>
                <a
                  href="/cdn-cgi/access/logout"
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  <LogOut className="size-4 shrink-0" aria-hidden="true" />
                  สลับบัญชีผ่าน Cloudflare Access
                </a>
                <button
                  type="button"
                  disabled={isChecking}
                  onClick={onReauthenticate}
                  className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-input bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors duration-150 enabled:hover:bg-muted disabled:opacity-60 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
                >
                  <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                  ตรวจสอบสิทธิ์อีกครั้ง
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isChecking}
                onClick={isUnauthenticated ? onReauthenticate : onRetry}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-150 enabled:hover:bg-primary-hover disabled:opacity-60 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
              >
                {isUnauthenticated ? (
                  <LogIn className="size-4 shrink-0" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
                )}
                {isUnauthenticated ? "เข้าสู่ระบบผ่าน Cloudflare Access อีกครั้ง" : "ตรวจสอบสิทธิ์อีกครั้ง"}
              </button>
            )}
          </div>
        ) : null}
      </section>
    </main>
  );
}
