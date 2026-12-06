import { useEffect, type RefObject } from "react";

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export interface UseDialogFocusTrapOptions {
  containerRef: RefObject<HTMLElement | null>;
  initialFocusRef: RefObject<HTMLElement | null>;
  returnFocusTo: HTMLElement | null;
  onEscape: () => void;
  escapeDisabled?: boolean;
  enabled?: boolean;
}

/**
 * Shared WCAG 2.2 AA dialog focus management: moves initial focus inside the dialog,
 * traps Tab / Shift+Tab cycling, closes on Escape (unless guarded), and restores focus
 * to the triggering control when unmounted.
 */
export function useDialogFocusTrap({
  containerRef,
  initialFocusRef,
  returnFocusTo,
  onEscape,
  escapeDisabled = false,
  enabled = true,
}: UseDialogFocusTrapOptions): void {
  useEffect(() => {
    initialFocusRef.current?.focus();

    return () => {
      if (returnFocusTo && document.contains(returnFocusTo)) {
        returnFocusTo.focus();
      }
    };
  }, [initialFocusRef, returnFocusTo]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!escapeDisabled) {
          onEscape();
        }
        return;
      }

      if (event.key === "Tab" && containerRef.current) {
        const focusables = Array.from(
          containerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        ).filter((element) => !element.matches(":disabled"));
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;
        const isOnDialogControl =
          active !== containerRef.current && containerRef.current.contains(active);

        if (event.shiftKey) {
          if (!isOnDialogControl || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!isOnDialogControl || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [containerRef, onEscape, escapeDisabled, enabled]);
}
