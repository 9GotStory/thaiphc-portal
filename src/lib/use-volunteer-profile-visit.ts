import { useCallback, useEffect, useRef, useState } from "react";
import {
  pushPortalHistory,
  readPortalHistoryState,
  type PortalHistoryState,
} from "./portal-routes.ts";

export interface VolunteerProfileVisit {
  osmId: string;
  fullName: string;
  page: number;
  rowIndex: number;
  scrollTop: number;
}

export function useVolunteerProfileVisit(onAcceptHistory: (state: PortalHistoryState) => void) {
  const latestVisit = useRef<{ key: string; index: number; profile: VolunteerProfileVisit } | null>(
    null,
  );
  const closeGuard = useRef<(() => boolean) | null>(null);
  const closing = useRef(false);
  const resumeAfterTraversal = useRef<(() => void) | null>(null);
  const [profile, setProfile] = useState<VolunteerProfileVisit | null>(null);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const state = readPortalHistoryState(event.state);
      const visit = latestVisit.current;
      if (visit && state.volunteerProfileVisit === visit.key) {
        setProfile(visit.profile);
        resumeAfterTraversal.current?.();
        resumeAfterTraversal.current = null;
      } else if (!closing.current && closeGuard.current?.() === false) {
        // Keep the editor mounted while the operator decides whether to accept Back.
        return;
      } else {
        setProfile(null);
      }
      closing.current = false;
      onAcceptHistory(state);
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [onAcceptHistory]);

  function openProfile(nextProfile: VolunteerProfileVisit) {
    const key = crypto.randomUUID();
    const index = pushPortalHistory({ volunteerProfileVisit: key });
    latestVisit.current = { key, index, profile: nextProfile };
    setProfile(nextProfile);
  }

  const replaceProfile = useCallback((nextProfile: VolunteerProfileVisit) => {
    const visit = latestVisit.current;
    if (visit) {
      latestVisit.current = { ...visit, profile: nextProfile };
    }
    setProfile(nextProfile);
  }, []);

  const discardAndCloseProfile = useCallback(() => {
    if (closing.current || resumeAfterTraversal.current) {
      return;
    }
    const state = readPortalHistoryState();
    if (state.volunteerProfileVisit === latestVisit.current?.key) {
      closing.current = true;
      window.history.back();
    } else {
      setProfile(null);
      onAcceptHistory(state);
    }
  }, [onAcceptHistory]);

  const resumeProfile = useCallback((onResume: () => void) => {
    const visit = latestVisit.current;
    const state = readPortalHistoryState();
    if (visit && state.volunteerProfileVisit !== visit.key) {
      if (!resumeAfterTraversal.current) {
        resumeAfterTraversal.current = onResume;
        window.history.go(visit.index - (state.portalIndex ?? 0));
      }
    } else {
      onResume();
    }
  }, []);

  const closeProfile = useCallback(() => {
    if (closeGuard.current?.() !== false) {
      discardAndCloseProfile();
    }
  }, [discardAndCloseProfile]);

  const setCloseGuard = useCallback((guard: (() => boolean) | null) => {
    closeGuard.current = guard;
  }, []);

  return {
    profile,
    openProfile,
    replaceProfile,
    closeProfile,
    discardAndCloseProfile,
    resumeProfile,
    setCloseGuard,
  };
}
