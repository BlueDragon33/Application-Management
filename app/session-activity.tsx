"use client";

import { useEffect } from "react";

// Renew only after actual foreground input, not a timer or background poll.
// The Worker owns expiry and the HttpOnly cookie; this component sees no token.
export default function SessionActivity() {
  useEffect(() => {
    if (window.location.protocol !== "https:") return;
    let nextAttempt = 0;
    let pending = false;
    let stopped = false;
    const activity = async (event: Event) => {
      if (stopped || !event.isTrusted || document.visibilityState !== "visible"
          || pending || Date.now() < nextAttempt) return;
      pending = true;
      // Back off after failure; never force logout, reload, or discard user data.
      nextAttempt = Date.now() + 60_000;
      try {
        const response = await fetch("/__account/session-renew", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers: { "x-am-session-activity": "1" },
        });
        if (response.status === 204) nextAttempt = Date.now() + 60 * 60 * 1000;
        else if (response.status === 404 || response.status === 405) stopped = true;
      } catch {
        // Transient network failure does not invalidate the current session.
      } finally {
        pending = false;
      }
    };
    window.addEventListener("pointerdown", activity, { passive: true });
    window.addEventListener("keydown", activity);
    return () => {
      stopped = true;
      window.removeEventListener("pointerdown", activity);
      window.removeEventListener("keydown", activity);
    };
  }, []);
  return null;
}
