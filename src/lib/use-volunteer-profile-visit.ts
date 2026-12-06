import { useCallback, useEffect, useRef, useState } from "react";

export interface VolunteerProfileVisit {
  osmId: string;
  fullName: string;
  page: number;
  rowIndex: number;
  scrollTop: number;
}

export function useVolunteerProfileVisit() {
  const latestVisit = useRef<{ key: string; profile: VolunteerProfileVisit } | null>(null);
  const closing = useRef(false);
  const [profile, setProfile] = useState<VolunteerProfileVisit | null>(null);

  useEffect(() => {
    function handlePopState(event: PopStateEvent) {
      const visit = latestVisit.current;
      setProfile(visit && event.state?.volunteerProfileVisit === visit.key ? visit.profile : null);
      closing.current = false;
    }

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function openProfile(nextProfile: VolunteerProfileVisit) {
    const key = crypto.randomUUID();
    // History stores an opaque marker. Record identifiers and list context stay in memory.
    window.history.pushState({ volunteerProfileVisit: key }, "");
    latestVisit.current = { key, profile: nextProfile };
    setProfile(nextProfile);
  }

  const closeProfile = useCallback(() => {
    if (!closing.current) {
      closing.current = true;
      window.history.back();
    }
  }, []);

  return { profile, openProfile, closeProfile };
}
