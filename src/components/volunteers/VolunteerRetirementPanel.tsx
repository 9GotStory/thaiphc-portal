import { useMutation, useQueryClient } from "@tanstack/react-query";
import { UserX } from "lucide-react";
import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from "react";
import {
  RETIREMENT_REASON_CODES,
  RETIREMENT_REASON_LABELS_TH,
  type RetirementReasonCode,
  type VolunteerProfileDetailResponse,
  type VolunteerRetirement,
} from "../../../shared/contracts.ts";
import type { PortalApiClient } from "../../api/portal-api-client.ts";
import { formatBangkokTimestamp } from "../../lib/formatters.ts";
import { PortalErrorAlert } from "../PortalErrorAlert.tsx";

const BUTTON_CLASS =
  "inline-flex min-h-11 items-center justify-center rounded-lg px-3.5 text-sm transition-colors duration-150 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const SECONDARY_BUTTON_CLASS = `${BUTTON_CLASS} border border-input bg-card font-medium text-foreground hover:bg-muted`;
const ERROR_ID = "retirement-reason-error";

export interface RetirementPanelHandle {
  /** Closes the reason form, if it is open. Returns whether it did. */
  dismissForm: () => boolean;
}

interface VolunteerRetirementPanelProps {
  ref?: Ref<RetirementPanelHandle>;
  osmId: string;
  retirement: VolunteerRetirement;
  apiClient: PortalApiClient;
}

export function VolunteerRetirementPanel({
  ref,
  osmId,
  retirement,
  apiClient,
}: VolunteerRetirementPanelProps) {
  const { reason, sourceUpdatedAt } = retirement;
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [selectedCode, setSelectedCode] = useState<RetirementReasonCode | null>(null);
  const [isChoiceMissing, setIsChoiceMissing] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);

  const mutation = useMutation({
    gcTime: 0,
    networkMode: "always",
    mutationFn: (reasonCode: RetirementReasonCode) =>
      apiClient.recordRetirementReason(osmId, { reasonCode }),
    onSuccess: (saved) => {
      queryClient.setQueryData<VolunteerProfileDetailResponse>(
        ["volunteer-detail", osmId],
        (detail) =>
          detail?.retirement
            ? { ...detail, retirement: { ...detail.retirement, reason: saved.reason } }
            : detail,
      );
      setIsEditing(false);
    },
  });

  function focusOptions() {
    const options = formRef.current?.querySelectorAll<HTMLInputElement>("input[type=radio]") ?? [];
    (Array.from(options).find((option) => option.checked) ?? options[0])?.focus();
  }

  useLayoutEffect(() => {
    if (isEditing) {
      focusOptions();
    } else if (wasEditing.current) {
      editButtonRef.current?.focus();
    }
    wasEditing.current = isEditing;
  }, [isEditing]);

  function openForm() {
    mutation.reset();
    setSelectedCode(reason?.code ?? null);
    setIsChoiceMissing(false);
    setIsEditing(true);
  }

  function dismissForm(): boolean {
    if (!isEditing) {
      return false;
    }
    if (!mutation.isPending) {
      setIsEditing(false);
    }
    return true;
  }

  useImperativeHandle(ref, () => ({ dismissForm }));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mutation.isPending) {
      return;
    }
    if (selectedCode === null) {
      setIsChoiceMissing(true);
      focusOptions();
      return;
    }
    mutation.mutate(selectedCode);
  }

  const hasError = isChoiceMissing || mutation.isError;

  return (
    <>
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted px-3 py-2.5 text-xs text-foreground">
        <UserX className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0 space-y-1 leading-relaxed">
          <p className="font-semibold">
            <span className="font-mono">RETIRED</span> — พ้นสภาพ อสม. ตามข้อมูล ThaiPHC
          </p>
          <p>
            ไม่แสดงในรายชื่อและไฟล์ Excel ตามปกติ และไม่ตรวจคุณภาพข้อมูล ข้อมูลที่พอร์ทัลเก็บไว้ไม่ถูกลบ ถ้ากลับมาเป็น
            อสม. ระบบจะย้ายกลับให้เองเมื่อซิงก์
          </p>
          {sourceUpdatedAt ? (
            <p className="text-muted-foreground">
              แก้ไขล่าสุดใน ThaiPHC{" "}
              <span className="font-mono tabular-nums">
                {formatBangkokTimestamp(sourceUpdatedAt)}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      <section
        aria-labelledby="retirement-reason-title"
        className="rounded-lg border border-border p-3.5 text-sm text-foreground"
      >
        <h3 id="retirement-reason-title" className="font-semibold">
          สาเหตุที่พ้นสภาพ
        </h3>
        {isEditing ? (
          <form ref={formRef} noValidate onSubmit={handleSubmit} className="mt-2 space-y-3">
            <fieldset
              role="radiogroup"
              aria-invalid={isChoiceMissing || undefined}
              aria-describedby={hasError ? ERROR_ID : undefined}
              className="grid grid-cols-1 gap-2"
            >
              <legend className="sr-only">เลือกสาเหตุที่พ้นสภาพ</legend>
              {RETIREMENT_REASON_CODES.map((code) => (
                <label
                  key={code}
                  className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 py-2 leading-normal has-checked:border-primary has-checked:bg-primary-soft has-checked:font-semibold has-checked:text-primary-hover has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2 ${
                    isChoiceMissing ? "border-critical-border" : "border-input"
                  }`}
                >
                  <input
                    type="radio"
                    name="retirement-reason"
                    value={code}
                    checked={selectedCode === code}
                    onChange={() => {
                      setSelectedCode(code);
                      setIsChoiceMissing(false);
                    }}
                    className="size-4 shrink-0 accent-primary focus-visible:outline-none"
                  />
                  <span className="min-w-0">{RETIREMENT_REASON_LABELS_TH[code]}</span>
                </label>
              ))}
            </fieldset>
            {hasError ? (
              <PortalErrorAlert
                variant="plain"
                alertId={ERROR_ID}
                {...(isChoiceMissing
                  ? { message: "เลือกสาเหตุก่อนบันทึก" }
                  : { error: mutation.error, fallbackMessage: "ไม่สามารถบันทึกสาเหตุได้" })}
              />
            ) : null}
            <p className="text-xs text-muted-foreground">ข้อมูลนี้เก็บในพอร์ทัลเท่านั้น ไม่ส่งกลับไป ThaiPHC</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-disabled={mutation.isPending}
                onClick={dismissForm}
                className={SECONDARY_BUTTON_CLASS}
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                aria-disabled={mutation.isPending}
                className={`${BUTTON_CLASS} bg-primary font-semibold text-primary-foreground hover:bg-primary-hover`}
              >
                {mutation.isPending ? "กำลังบันทึก..." : "บันทึกสาเหตุ"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="mt-1">
              {reason ? RETIREMENT_REASON_LABELS_TH[reason.code] : "ThaiPHC ไม่ได้ระบุ"}
            </p>
            <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">
              {reason ? (
                <>
                  บันทึกโดย {reason.recordedByEmail} ·{" "}
                  <span className="font-mono whitespace-nowrap tabular-nums">
                    {formatBangkokTimestamp(reason.recordedAtUtc)}
                  </span>
                </>
              ) : (
                "ไม่ต้องกรอกก็ได้ ถ้าทราบสาเหตุและอยากเก็บไว้ ให้กดบันทึกเพิ่ม"
              )}
            </p>
            <button
              ref={editButtonRef}
              type="button"
              onClick={openForm}
              className={`mt-3 ${SECONDARY_BUTTON_CLASS}`}
            >
              {reason ? "แก้ไขสาเหตุ" : "เพิ่มสาเหตุ (ไม่บังคับ)"}
            </button>
          </>
        )}
        <p role="status" className="sr-only">
          {mutation.isSuccess && !isEditing ? "บันทึกสาเหตุแล้ว" : ""}
        </p>
      </section>
    </>
  );
}
