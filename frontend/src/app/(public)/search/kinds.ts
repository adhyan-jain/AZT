import type { SearchResult } from "@/types/api";

export const kinds: Record<SearchResult["type"], string> = {
  story: "खबर", issue: "अंक", page: "छपा पन्ना", person: "व्यक्ति", organisation: "संस्था",
  event: "कार्यक्रम", directory: "निर्देशिका", place: "जगह", topic: "विषय", community: "समाज",
};
