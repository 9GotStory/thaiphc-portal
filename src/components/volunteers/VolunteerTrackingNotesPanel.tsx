import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Pencil, Save, StickyNote, X } from "lucide-react";
import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type Ref,
} from "react";
import {
  getTrackingFollowUpLabel,
  TRACKING_FOLLOW_UP_STATUS_LABELS,
  type TrackingFollowUpStatus,
  type TrackingNoteItem,
  type UpsertTrackingNoteRequest,
  type VolunteerProfileDetailResponse,
} from "../../../shared/contracts.ts";
import { mayContainSensitiveNumber } from "../../../shared/sensitive-numbers.ts";
import type { PortalApiClient } from "../../api/portal-api-client.ts";
import { formatBangkokDate, formatBangkokTimestamp } from "../../lib/formatters.ts";
import { PortalErrorAlert } from "../PortalErrorAlert.tsx";

const FOLLOW_UP_STATUS_KEYS = Object.keys(
  TRACKING_FOLLOW_UP_STATUS_LABELS,
) as TrackingFollowUpStatus[];

export const FOLLOW_UP_STATUS_BADGE_CLASSES: Readonly<Record<TrackingFollowUpStatus, string>> = {
  NOT_STARTED: "border-border bg-muted text-muted-foreground",
  NOTIFIED_FACILITY: "border-info-border bg-info-bg text-info-fg",
  FACILITY_FIXING: "border-paused-border bg-paused-bg text-paused-fg",
  AWAITING_SYNC_VERIFY: "border-clean-border bg-clean-bg text-clean-fg",
};

export const TRACKING_NOTES_HEADING_ID = "volunteer-tracking-notes-title";

const CREATE_TEXT_INPUT_ID = "tracking-note-text-input";

function getEditTextInputId(noteId: number): string {
  return `edit-note-text-${noteId}`;
}

interface SensitiveNumberWarningProps {
  textId: string;
  disabled: boolean;
  onGoBack: () => void;
  onSaveAnyway: () => void;
}

function SensitiveNumberWarning({
  textId,
  disabled,
  onGoBack,
  onSaveAnyway,
}: SensitiveNumberWarningProps) {
  const goBackRef = useRef<HTMLButtonElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    goBackRef.current?.focus({ preventScroll: true });
    boxRef.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  return (
    <div
      ref={boxRef}
      className="space-y-2.5 rounded-lg border border-warning-border bg-warning-bg px-3.5 py-2.5 text-sm text-warning-fg"
    >
      <p id={textId} className="flex items-start gap-2 leading-relaxed">
        <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          โน้ตนี้อาจมีเลขบัตรประชาชนหรือเลขบัญชีธนาคาร ถ้าบันทึกต่อ ระบบจะปิดบังเลขในรายชื่อ อสม. และ Safe Handoff
          Export แต่จะแสดงเลขเต็มใน Volunteer Profile และ Full Audit Export
        </span>
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          ref={goBackRef}
          type="button"
          aria-describedby={textId}
          onClick={onGoBack}
          className="inline-flex min-h-11 items-center rounded-md border border-input bg-card px-3 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          กลับไปแก้
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={onSaveAnyway}
          className="inline-flex min-h-11 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          บันทึกต่อ
        </button>
      </div>
    </div>
  );
}

interface NoteEditorFieldsProps {
  statusInputId: string;
  textInputId: string;
  statusLabel: string;
  textLabel: string;
  placeholder?: string;
  followUpStatus: TrackingFollowUpStatus;
  noteText: string;
  error: unknown;
  fallbackErrorMessage: string;
  disabled: boolean;
  showNumberWarning: boolean;
  onChangeStatus: (status: TrackingFollowUpStatus) => void;
  onChangeText: (text: string) => void;
  onGoBack: () => void;
  onSaveAnyway: () => void;
}

function NoteEditorFields({
  statusInputId,
  textInputId,
  statusLabel,
  textLabel,
  placeholder,
  followUpStatus,
  noteText,
  error,
  fallbackErrorMessage,
  disabled,
  showNumberWarning,
  onChangeStatus,
  onChangeText,
  onGoBack,
  onSaveAnyway,
}: NoteEditorFieldsProps) {
  const errorId = `${textInputId}-error`;
  const hasError = Boolean(error);

  return (
    <>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <div className="sm:col-span-1">
          <label htmlFor={statusInputId} className="mb-1 block text-sm font-medium text-foreground">
            {statusLabel}
          </label>
          <select
            id={statusInputId}
            disabled={disabled}
            value={followUpStatus}
            onChange={(e) => onChangeStatus(e.target.value as TrackingFollowUpStatus)}
            className="min-h-11 w-full rounded-md border border-input bg-card px-2.5 py-1.5 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-70 sm:text-sm"
          >
            {FOLLOW_UP_STATUS_KEYS.map((statusKey) => (
              <option key={statusKey} value={statusKey}>
                {getTrackingFollowUpLabel(statusKey)}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor={textInputId} className="mb-1 block text-sm font-medium text-foreground">
            {textLabel}
          </label>
          <textarea
            id={textInputId}
            rows={3}
            disabled={disabled}
            value={noteText}
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? errorId : undefined}
            onChange={(e) => onChangeText(e.target.value)}
            placeholder={placeholder}
            className={`w-full rounded-md border bg-card px-2.5 py-1.5 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-70 sm:text-sm ${
              hasError ? "border-critical-border" : "border-input"
            }`}
          />
        </div>
      </div>

      {showNumberWarning ? (
        <SensitiveNumberWarning
          textId={`${textInputId}-number-warning`}
          disabled={disabled}
          onGoBack={onGoBack}
          onSaveAnyway={onSaveAnyway}
        />
      ) : null}

      {error ? (
        <PortalErrorAlert
          variant="plain"
          alertId={errorId}
          {...(typeof error === "string"
            ? { message: error }
            : { error, fallbackMessage: fallbackErrorMessage })}
        />
      ) : null}
    </>
  );
}

function NoteAuthorLine({ note }: { note: TrackingNoteItem }) {
  if (note.updatedAtUtc === note.createdAtUtc) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-xs tabular-nums text-muted-foreground">
        <span>{note.authorEmail}</span>
        <span>อัปเดต {formatBangkokTimestamp(note.updatedAtUtc)}</span>
      </div>
    );
  }

  return (
    <p className="wrap-anywhere font-mono text-xs leading-normal tabular-nums text-muted-foreground">
      {note.originalAuthorEmail ? `เขียนโดย ${note.originalAuthorEmail} · ` : null}
      แก้ไขล่าสุดโดย {note.authorEmail} ·{" "}
      <span className="whitespace-nowrap">{formatBangkokDate(note.updatedAtUtc)}</span>
    </p>
  );
}

export interface TrackingNotesPanelHandle {
  /** Closes the number warning, if one is open. Returns whether it did. */
  dismissNumberWarning: () => boolean;
}

interface VolunteerTrackingNotesPanelProps {
  ref?: Ref<TrackingNotesPanelHandle>;
  osmId: string;
  bankAccountMasked: string | null;
  notes: readonly TrackingNoteItem[];
  apiClient: PortalApiClient;
  onDraftChange: (isDirty: boolean, isSaving: boolean) => void;
}

export function VolunteerTrackingNotesPanel({
  ref,
  osmId,
  bankAccountMasked,
  notes,
  apiClient,
  onDraftChange,
}: VolunteerTrackingNotesPanelProps) {
  const queryClient = useQueryClient();
  const initialCreateStatus: TrackingFollowUpStatus = notes[0]?.followUpStatus ?? "NOT_STARTED";
  const [followUpStatus, setFollowUpStatus] = useState<TrackingFollowUpStatus>(initialCreateStatus);
  const [createStatusBaseline, setCreateStatusBaseline] =
    useState<TrackingFollowUpStatus>(initialCreateStatus);
  const [noteText, setNoteText] = useState("");
  const [formError, setFormError] = useState<unknown>(null);

  const [editingNote, setEditingNote] = useState<TrackingNoteItem | null>(null);
  const [editStatus, setEditStatus] = useState<TrackingFollowUpStatus>("NOT_STARTED");
  const [editText, setEditText] = useState("");
  const [editError, setEditError] = useState<unknown>(null);
  const [savedEditor, setSavedEditor] = useState<"create" | number | null>(null);
  const [isWriting, setIsWriting] = useState(false);
  const [warnedEditor, setWarnedEditor] = useState<"create" | "edit" | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  async function refreshSavedNote(note: TrackingNoteItem) {
    queryClient.setQueryData<VolunteerProfileDetailResponse>(
      ["volunteer-detail", osmId],
      (detail) => {
        if (!detail) {
          return detail;
        }
        const trackingNotes = [note, ...detail.trackingNotes.filter(({ id }) => id !== note.id)];
        trackingNotes.sort((a, b) => b.updatedAtUtc.localeCompare(a.updatedAtUtc) || b.id - a.id);
        return { ...detail, trackingNotes };
      },
    );
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["volunteer-detail", osmId] }),
      queryClient.invalidateQueries({ queryKey: ["volunteers-audit"] }),
    ]);
  }

  const createMutation = useMutation({
    mutationKey: ["volunteer-tracking-note", osmId],
    gcTime: 0,
    networkMode: "always",
    mutationFn: (payload: UpsertTrackingNoteRequest) =>
      apiClient.createTrackingNote(osmId, payload),
    onSuccess: ({ note }) => {
      setIsWriting(false);
      setNoteText("");
      setCreateStatusBaseline(note.followUpStatus);
      setSavedEditor("create");
      return refreshSavedNote(note);
    },
    onError: (error) => {
      setIsWriting(false);
      setFormError(error);
    },
  });

  const updateMutation = useMutation({
    mutationKey: ["volunteer-tracking-note", osmId],
    gcTime: 0,
    networkMode: "always",
    mutationFn: (payload: {
      noteId: number;
      followUpStatus: TrackingFollowUpStatus;
      noteText: string;
    }) =>
      apiClient.updateTrackingNote(osmId, payload.noteId, {
        followUpStatus: payload.followUpStatus,
        noteText: payload.noteText,
      }),
    onSuccess: ({ note }) => {
      setIsWriting(false);
      setEditingNote(null);
      setEditText("");
      setSavedEditor(note.id);
      return refreshSavedNote(note);
    },
    onError: (error) => {
      setIsWriting(false);
      setEditError(error);
    },
  });

  const isPending = createMutation.isPending || updateMutation.isPending;
  const hasUnsavedNote =
    noteText !== "" ||
    followUpStatus !== createStatusBaseline ||
    (editingNote !== null &&
      (editStatus !== editingNote.followUpStatus || editText !== editingNote.noteText));
  useLayoutEffect(() => {
    onDraftChange(hasUnsavedNote, isWriting);
  }, [hasUnsavedNote, isWriting, onDraftChange]);

  function dismissNumberWarning(): boolean {
    if (warnedEditor === null) {
      return false;
    }
    setWarnedEditor(null);
    const textInputId =
      warnedEditor === "edit" && editingNote
        ? getEditTextInputId(editingNote.id)
        : CREATE_TEXT_INPUT_ID;
    document.getElementById(textInputId)?.focus();
    return true;
  }
  useImperativeHandle(ref, () => ({ dismissNumberWarning }));

  function closeNumberWarning(editor: "create" | "edit") {
    setWarnedEditor((current) => (current === editor ? null : current));
  }

  /** The button that was pressed goes away, so the focus must not fall back to the page. */
  function saveAnyway(save: () => void) {
    setWarnedEditor(null);
    headingRef.current?.focus({ preventScroll: true });
    save();
  }

  function saveNewNote() {
    setIsWriting(true);
    createMutation.mutate({ followUpStatus, noteText: noteText.trim() });
  }

  function saveEditedNote(noteId: number) {
    setIsWriting(true);
    updateMutation.mutate({ noteId, followUpStatus: editStatus, noteText: editText.trim() });
  }

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) {
      return;
    }
    setSavedEditor(null);
    const trimmed = noteText.trim();
    if (trimmed.length === 0) {
      setFormError("กรุณากรอกรายละเอียดบันทึกติดตามก่อนบันทึก");
      return;
    }
    setFormError(null);
    if (mayContainSensitiveNumber(trimmed, bankAccountMasked)) {
      setWarnedEditor("create");
      return;
    }
    saveNewNote();
  }

  function startEdit(note: TrackingNoteItem) {
    setEditingNote(note);
    setEditStatus(note.followUpStatus);
    setEditText(note.noteText);
    setEditError(null);
  }

  function handleUpdateSubmit(event: FormEvent<HTMLFormElement>, noteId: number) {
    event.preventDefault();
    if (isPending) {
      return;
    }
    setSavedEditor(null);
    const trimmed = editText.trim();
    if (trimmed.length === 0) {
      setEditError("กรุณากรอกรายละเอียดบันทึกติดตาม");
      return;
    }
    setEditError(null);
    if (mayContainSensitiveNumber(trimmed, bankAccountMasked)) {
      setWarnedEditor("edit");
      return;
    }
    saveEditedNote(noteId);
  }

  return (
    <section
      aria-label="บันทึกติดตามงาน (Tracking Note)"
      className="space-y-3 rounded-xl border border-border bg-muted/35 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          ref={headingRef}
          id={TRACKING_NOTES_HEADING_ID}
          tabIndex={-1}
          className="flex scroll-mt-3 items-center gap-1.5 rounded text-base font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-ring"
        >
          <StickyNote className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>บันทึกติดตามงาน ({notes.length})</span>
        </h3>
        <span className="rounded border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
          บันทึกภายใน สสอ. — ไม่ส่งกลับไปยัง ThaiPHC
        </span>
      </div>

      {/* Create Tracking Note Form */}
      <form
        onSubmit={handleCreateSubmit}
        autoComplete="off"
        className="space-y-2.5 rounded-lg border border-border bg-card p-3"
      >
        <NoteEditorFields
          statusInputId="tracking-note-status-select"
          textInputId={CREATE_TEXT_INPUT_ID}
          statusLabel="สถานะติดตามงาน"
          textLabel="รายละเอียดบันทึกติดตาม"
          placeholder="เช่น แจ้ง รพ.สต. ให้ตรวจสอบข้อมูลแล้ว"
          followUpStatus={followUpStatus}
          noteText={noteText}
          error={formError}
          fallbackErrorMessage="ไม่สามารถบันทึกติดตามงานได้"
          disabled={isPending}
          onChangeStatus={(status) => {
            setSavedEditor(null);
            setFollowUpStatus(status);
          }}
          onChangeText={(text) => {
            setSavedEditor(null);
            setNoteText(text);
            closeNumberWarning("create");
          }}
          showNumberWarning={warnedEditor === "create"}
          onGoBack={dismissNumberWarning}
          onSaveAnyway={() => saveAnyway(saveNewNote)}
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-sm font-medium text-clean-fg">
            {savedEditor === "create" ? "บันทึกติดตามสำเร็จ" : null}
          </p>
          {warnedEditor !== "create" ? (
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Save className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{createMutation.isPending && isWriting ? "กำลังบันทึก..." : "บันทึกโน้ต"}</span>
            </button>
          ) : null}
        </div>
      </form>

      {/* Chronological Tracking Note History */}
      {notes.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          ยังไม่มีบันทึกติดตามสำหรับ อสม. รายนี้ — บันทึกที่นี่จะคงอยู่ตลอดทุกครั้งที่ซิงก์ข้อมูลใหม่
        </p>
      ) : (
        <ul className="space-y-2">
          {notes.map((note) => {
            const isEditing = editingNote?.id === note.id;
            return (
              <li key={note.id} className="rounded-lg border border-border bg-card p-3">
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleUpdateSubmit(e, note.id)}
                    autoComplete="off"
                    className="space-y-2.5"
                  >
                    <NoteEditorFields
                      statusInputId={`edit-note-status-${note.id}`}
                      textInputId={getEditTextInputId(note.id)}
                      statusLabel="แก้ไขสถานะติดตามงาน"
                      textLabel="แก้ไขรายละเอียดบันทึกติดตาม"
                      followUpStatus={editStatus}
                      noteText={editText}
                      error={editError}
                      fallbackErrorMessage="ไม่สามารถแก้ไขบันทึกติดตามงานได้"
                      disabled={isPending}
                      onChangeStatus={(status) => {
                        setSavedEditor(null);
                        setEditStatus(status);
                      }}
                      onChangeText={(text) => {
                        setSavedEditor(null);
                        setEditText(text);
                        closeNumberWarning("edit");
                      }}
                      showNumberWarning={warnedEditor === "edit"}
                      onGoBack={dismissNumberWarning}
                      onSaveAnyway={() => saveAnyway(() => saveEditedNote(note.id))}
                    />

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setEditingNote(null);
                          setEditText("");
                          setEditError(null);
                          closeNumberWarning("edit");
                        }}
                        className="inline-flex min-h-11 items-center gap-1 rounded-md border border-input bg-card px-2.5 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
                      >
                        <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>ยกเลิก</span>
                      </button>
                      {warnedEditor !== "edit" ? (
                        <button
                          type="submit"
                          disabled={isPending}
                          className="inline-flex min-h-11 items-center gap-1 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:opacity-60 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                        >
                          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{updateMutation.isPending ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}</span>
                        </button>
                      ) : null}
                    </div>
                  </form>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium ${FOLLOW_UP_STATUS_BADGE_CLASSES[note.followUpStatus]}`}
                      >
                        <StickyNote className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{getTrackingFollowUpLabel(note.followUpStatus)}</span>
                      </span>
                      <button
                        type="button"
                        aria-label={`แก้ไขบันทึกติดตาม #${note.id}`}
                        disabled={isPending || editingNote !== null}
                        onClick={() => startEdit(note)}
                        className="inline-flex min-h-11 items-center gap-1 rounded border border-input bg-card px-2 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
                      >
                        <Pencil className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>แก้ไข</span>
                      </button>
                    </div>

                    <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-relaxed text-foreground">
                      {note.noteText}
                    </p>

                    <NoteAuthorLine note={note} />
                  </div>
                )}
                <p role="status" className="text-sm font-medium text-clean-fg">
                  {savedEditor === note.id ? "บันทึกการแก้ไขสำเร็จ" : null}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
