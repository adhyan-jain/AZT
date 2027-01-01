import type { SearchResult } from "@/types/api";

export const kinds: Record<SearchResult["type"], string> = {
  story: "Story", issue: "Issue", page: "Print page", person: "Person", organisation: "Organisation",
  event: "Event", directory: "Directory", place: "Place", topic: "Topic", community: "Community",
};
