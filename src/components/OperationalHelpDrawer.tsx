import {
  AlertTriangle,
  BookOpen,
  OctagonAlert,
  RefreshCw,
  Search,
  ShieldCheck,
  UserMinus,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { QUALITY_RULE_CATALOG, type QualitySeverity } from "../../shared/contracts.ts";
import { useDialogFocusTrap } from "../lib/use-dialog-focus-trap.ts";

interface OperationalHelpDrawerProps {
  returnFocusTo: HTMLElement | null;
  onClose: () => void;
}

export function OperationalHelpDrawer({ returnFocusTo, onClose }: OperationalHelpDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [ruleSearch, setRuleSearch] = useState("");
  const [severityFilter, setSeverityFilter] = useState<"ALL" | QualitySeverity>("ALL");

  useDialogFocusTrap({
    containerRef: drawerRef,
    initialFocusRef: closeButtonRef,
    returnFocusTo,
    onEscape: onClose,
  });

  const filteredRules = useMemo(() => {
    const query = ruleSearch.trim().toLowerCase();
    return QUALITY_RULE_CATALOG.filter((rule) => {
      if (severityFilter !== "ALL" && rule.severity !== severityFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        rule.labelTh.toLowerCase().includes(query) || rule.ruleCode.toLowerCase().includes(query)
      );
    });
  }, [ruleSearch, severityFilter]);

  const criticalCount = QUALITY_RULE_CATALOG.filter((r) => r.severity === "CRITICAL").length;
  const warningCount = QUALITY_RULE_CATALOG.filter((r) => r.severity === "WARNING").length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="operational-help-title"
        aria-describedby="operational-help-subtitle"
        tabIndex={-1}
        className="flex h-full w-full flex-col bg-card shadow-[var(--shadow-drawer)] md:max-w-2xl"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-border bg-card px-5 py-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <h2
                id="operational-help-title"
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                คู่มือการใช้งานพอร์ทัลตรวจสอบคุณภาพ อสม.
              </h2>
            </div>
            <p id="operational-help-subtitle" className="text-xs text-muted-foreground">
              แนวทางปฏิบัติงานสำหรับเจ้าหน้าที่ สสอ.สอง (District Operator) — จ.แพร่ 54 / อ.สอง 5406
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="ปิดคู่มือการใช้งาน"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
          {/* 1. 4-Step Audit Loop */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-foreground">
              1. ขั้นตอนการตรวจคุณภาพข้อมูลและส่งต่อ รพ.สต.
            </h3>
            <ol className="space-y-2 rounded-xl border border-border bg-muted/35 p-3.5 text-xs leading-relaxed text-foreground">
              <li>
                <span className="font-semibold">ขั้นที่ 1 — ซิงก์ข้อมูล (Manual Sync):</span> ใช้{" "}
                <span className="font-semibold">Incremental Sync</span> สำหรับการอัปเดตปกติ หรือ{" "}
                <span className="font-semibold">Subdistrict Refresh</span> เมื่อ รพ.สต.
                แจ้งว่าแก้ไขข้อมูลใน ThaiPHC แล้ว (ระบบอ่านอย่างเดียว ไม่แก้ไขข้อมูลต้นทาง)
              </li>
              <li>
                <span className="font-semibold">ขั้นที่ 2 — จัดลำดับความสำคัญบนแดชบอร์ด:</span> ตรวจสอบกลุ่ม{" "}
                <span className="font-semibold text-critical-fg">CRITICAL</span> และกลุ่ม{" "}
                <span className="font-semibold">ยังไม่ระบุหน่วยบริการ</span> ก่อน
                เพื่อป้องกันผลกระทบต่อสิทธิค่าป่วยการ
              </li>
              <li>
                <span className="font-semibold">ขั้นที่ 3 — ตรวจระเบียนและบันทึกติดตาม:</span> เปิดหน้าต่าง
                Volunteer Profile ครบ 6 ส่วนเพื่อตรวจฟิลด์ที่ขาด และจด{" "}
                <span className="font-semibold">Tracking Note</span> ภายใน สสอ.
                (ไม่ถูกเขียนทับเมื่อซิงก์ใหม่)
              </li>
              <li>
                <span className="font-semibold">ขั้นที่ 4 — ส่งออกไฟล์แก้ไขและซิงก์ยืนยัน:</span> ส่งออก{" "}
                <span className="font-semibold">Safe Handoff Export</span> ให้ รพ.สต. แก้ไขใน ThaiPHC
                จากนั้นซิงก์ซ้ำเพื่อให้พอร์ทัลปิดรายการข้อบกพร่องเป็น RESOLVED อัตโนมัติ
              </li>
            </ol>
          </section>

          {/* 2. Policy Highlights: Missing in Source, Sync Mode, PDPA */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-foreground">
              2. นโยบายคงระเบียนและความเป็นส่วนตัว (PDPA)
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 rounded-xl border border-missing-border bg-missing-bg/50 p-3.5 text-xs leading-relaxed">
                <h4 className="flex items-center gap-1.5 font-semibold text-missing-fg">
                  <UserMinus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Missing in Source (ไม่พบในต้นทาง)</span>
                </h4>
                <p className="text-foreground">
                  หมายถึง อสม. ที่เคยซิงก์ไว้แล้วแต่ไม่ปรากฏในรายชื่อปกติของ ThaiPHC รอบล่าสุด และ ThaiPHC
                  ไม่ได้แจ้งว่าพ้นสภาพ ระบบจะคงระเบียนและ Tracking Note ไว้ให้ตรวจสอบย้อนหลังโดยไม่ลบข้อมูลอัตโนมัติ
                </p>
                <p className="text-foreground">
                  คนที่ ThaiPHC แจ้งว่าพ้นสภาพ ระบบจะย้ายออกจากรายชื่อปกติและเลิกตรวจคุณภาพข้อมูลให้เองเมื่อซิงก์
                  ข้อมูลเดิมยังอยู่ครบ ส่วนคนที่พ้นสภาพก่อนเริ่มใช้พอร์ทัล ระบบเก็บเฉพาะข้อมูลพื้นฐาน ดูได้โดยเลือก “พ้นสภาพ”
                  ในตัวกรองสถานะในต้นทาง
                </p>
              </div>

              <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary-soft/60 p-3.5 text-xs leading-relaxed">
                <h4 className="flex items-center gap-1.5 font-semibold text-primary-hover">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>ความเป็นส่วนตัว (PDPA) และการส่งออก</span>
                </h4>
                <p className="text-foreground">
                  เลขบัตรประชาชนและเลขบัญชีถูกปิดบังโดยค่าเริ่มต้น การเปิดดูรายคนและส่งออกไฟล์ทุกครั้งจะบันทึกใน Audit
                  Log ใช้ <span className="font-semibold">Safe Handoff Export</span> สำหรับ รพ.สต.
                  และใช้ <span className="font-semibold">Full Audit Export</span> ภายใน สสอ. เท่านั้น
                </p>
              </div>
            </div>
          </section>

          {/* 3. Sync Modes & Shortcuts */}
          <section className="space-y-2 rounded-xl border border-border bg-card p-3.5 text-xs leading-relaxed">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <RefreshCw className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>3. โหมดซิงก์และคีย์ลัดการทำงาน</span>
            </h3>
            <ul className="space-y-1 text-muted-foreground">
              <li>
                <span className="font-semibold text-foreground">Incremental Sync:</span>{" "}
                ดึงเฉพาะรายใหม่หรือรายที่มีการเปลี่ยนแปลง เหมาะสำหรับใช้งานประจำ
              </li>
              <li>
                <span className="font-semibold text-foreground">Subdistrict Refresh:</span>{" "}
                บังคับโหลดใหม่ทั้งตำบลที่เลือก หลัง รพ.สต. แก้ไขข้อมูลใน ThaiPHC
              </li>
              <li>
                <span className="font-semibold text-foreground">Full Refresh:</span>{" "}
                บังคับโหลดใหม่ครบทุกตำบลในอำเภอสอง (ใช้เวลาประมาณ 2.5–3.5 นาที รองรับ Pause/Resume)
              </li>
              <li>
                <span className="font-semibold text-foreground">คีย์ลัดในหน้าต่างรายละเอียด อสม.:</span>{" "}
                กด <kbd className="rounded border border-border bg-muted px-1 font-mono">Alt+←</kbd>{" "}
                / <kbd className="rounded border border-border bg-muted px-1 font-mono">Alt+→</kbd>{" "}
                เพื่อเลื่อนดู อสม. คนก่อนหน้า/ถัดไปในหน้านี้ และกด{" "}
                <kbd className="rounded border border-border bg-muted px-1 font-mono">Esc</kbd>{" "}
                เพื่อปิด
              </li>
            </ul>
          </section>

          {/* 4. Searchable 27 Quality Rules Catalog */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                4. เกณฑ์ตรวจคุณภาพข้อมูลทั้งหมด ({QUALITY_RULE_CATALOG.length} เกณฑ์)
              </h3>
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                CRITICAL {criticalCount} · WARNING {warningCount}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={ruleSearch}
                  onChange={(event) => setRuleSearch(event.target.value)}
                  aria-label="ค้นหาเกณฑ์ตรวจคุณภาพ"
                  placeholder="ค้นหาชื่อฟิลด์หรือเกณฑ์..."
                  className="min-h-11 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-base text-foreground placeholder:text-muted-foreground sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                />
              </div>

              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs">
                {(
                  [
                    { id: "ALL", label: "ทั้งหมด" },
                    { id: "CRITICAL", label: `CRITICAL (${criticalCount})` },
                    { id: "WARNING", label: `WARNING (${warningCount})` },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={severityFilter === option.id}
                    onClick={() => setSeverityFilter(option.id)}
                    className={`min-h-9 rounded-md px-2.5 font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      severityFilter === option.id
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredRules.length === 0 ? (
              <p className="rounded-lg border border-border bg-muted/30 px-3 py-4 text-center text-xs text-muted-foreground">
                ไม่พบเกณฑ์ที่ตรงกับคำค้นหา
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {filteredRules.map((rule) => {
                  const isCritical = rule.severity === "CRITICAL";
                  return (
                    <li
                      key={rule.ruleCode}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-medium text-foreground">{rule.labelTh}</p>
                        <p className="font-mono text-xs text-muted-foreground">{rule.ruleCode}</p>
                      </div>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${
                          isCritical
                            ? "border-critical-border bg-critical-bg text-critical-fg"
                            : "border-warning-border bg-warning-bg text-warning-fg"
                        }`}
                      >
                        {isCritical ? (
                          <OctagonAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        {rule.severity}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
