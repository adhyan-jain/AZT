type AnalyticsEvent =
  | { metric: "issue_open" | "download"; issueId: number }
  | { metric: "page_read"; issueId: number; page: number }
  | { metric: "story_read"; storyId: number }
  | { metric: "share_click"; target: "issue" | "story"; id: number; channel: "whatsapp" | "native" | "copy" }
  | { metric: "empty_search"; term: string }
  | { metric: "returning_readership"; returning: boolean };

function privateSignal() {
  return navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}

export function track(event: AnalyticsEvent) {
  if (privateSignal()) return;
  void fetch("/api/analytics", {
    method: "POST", credentials: "omit", cache: "no-store", keepalive: true,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(event),
  }).catch(() => undefined);
}

export function markReadership() {
  if (privateSignal()) return;
  try {
    if (sessionStorage.getItem("azt-read-session")) return;
    const returning = localStorage.getItem("azt-read-before") === "yes";
    localStorage.setItem("azt-read-before", "yes");
    sessionStorage.setItem("azt-read-session", "yes");
    track({ metric: "returning_readership", returning });
  } catch {
    // A browser that blocks storage has no returning readership signal.
  }
}
