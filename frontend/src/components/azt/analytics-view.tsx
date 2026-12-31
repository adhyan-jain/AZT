"use client";

import { useEffect, useRef } from "react";
import { markReadership, track } from "@/lib/analytics";

export default function AnalyticsView({ storyId, issueId, term }: {
  storyId?: number; issueId?: number; term?: string;
}) {
  const previous = useRef("");
  useEffect(() => {
    const key = JSON.stringify([storyId, issueId, term]);
    if (previous.current === key) return;
    previous.current = key;
    if (storyId) {
      track({ metric: "story_read", storyId });
      markReadership();
    } else if (issueId) {
      track({ metric: "issue_open", issueId });
      markReadership();
    } else if (term) {
      const normalized = term.normalize("NFKC");
      if (!normalized.includes("@") && (normalized.match(/\p{Nd}/gu)?.length ?? 0) <= 6) track({ metric: "empty_search", term });
    }
  }, [storyId, issueId, term]);
  return null;
}
