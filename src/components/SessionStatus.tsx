import { OctagonAlert, RefreshCw, ShieldAlert } from "lucide-react";
import { PortalApiError } from "../api/portal-api-client.ts";

interface SessionStatusProps {
  error: Error | null;
  isChecking: boolean;
  onRetry: () => void;
}

export function SessionStatus({ error, isChecking, onRetry }: SessionStatusProps) {
  const isAccessDenied =
    error instanceof PortalApiError && (error.status === 401 || error.status === 403);
  const errorCode = error instanceof PortalApiError ? error.code : "SESSION_ERROR";
  const Icon = isChecking ? RefreshCw : isAccessDenied ? ShieldAlert : OctagonAlert;

  return (
    <main className="grid min-h-screen place-items-center bg-primary-soft p-4 sm:p-6">
      <section className="w-full max-w-md rounded-2xl border border-primary/20 border-t-4 border-t-primary bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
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
              : isAccessDenied
                ? "จำเป็นต้องยืนยันตัวตนผ่าน Cloudflare Access"
                : "ไม่สามารถเชื่อมต่อบริการของพอร์ทัลได้"}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {isChecking
              ? "รอการยืนยันสิทธิ์จาก Cloudflare Access"
              : isAccessDenied
                ? "ใช้บัญชีอีเมลของเจ้าหน้าที่ สสอ. (District Operator) ที่ได้รับสิทธิ์ผ่าน Cloudflare Access"
                : "ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองอีกครั้ง"}
          </p>
          {isChecking ? null : (
            <p className="font-mono text-xs break-words text-muted-foreground">{errorCode}</p>
          )}
        </div>
        {error ? (
          <button
            type="button"
            disabled={isChecking}
            onClick={onRetry}
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-colors duration-150 enabled:hover:bg-primary-hover disabled:opacity-60 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
            ตรวจสอบสิทธิ์อีกครั้ง
          </button>
        ) : null}
      </section>
    </main>
  );
}
