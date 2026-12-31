export const blockLabels = {
  lead: "मुख्य खबरें", latest: "ताज़ा खबरें", picks: "चुनी हुई खबरें", topic: "विषय की खबरें",
  issue: "वर्तमान अंक", archive: "पुराने अंक", events: "आगामी कार्यक्रम", videos: "वीडियो",
  gallery: "फोटो गैलरी", introduction: "हमारे बारे में", achievements: "हमारी उपलब्धियाँ", submit: "समाचार भेजें",
};

export type HomeBlock = {
  type: keyof typeof blockLabels;
  title: string;
  hidden: boolean;
  pinnedIds: number[];
  expiresAt: string | null;
  limit: number;
  fallback: "latest" | "hide";
  collectionSlug: string | null;
  feed: "communities" | "regions" | null;
};

export const newBlock = (type: HomeBlock["type"] = "latest", overrides: Partial<HomeBlock> = {}): HomeBlock => ({
  type, title: blockLabels[type], hidden: false, pinnedIds: [], expiresAt: null, limit: 5,
  fallback: "latest", collectionSlug: null, feed: type === "topic" ? "communities" : null, ...overrides,
});

export const homeDefaults = [
  newBlock("issue", { limit: 1 }), newBlock("lead", { limit: 3 }), newBlock("latest"),
  newBlock("topic", { title: "समाज", limit: 4 }), newBlock("topic", { title: "दिल्ली", feed: "regions", limit: 4 }),
  newBlock("events", { limit: 3 }), newBlock("archive"), newBlock("submit"),
  newBlock("picks", { hidden: true }), newBlock("videos", { hidden: true }),
  newBlock("gallery", { hidden: true }), newBlock("introduction", { hidden: true }), newBlock("achievements", { hidden: true }),
];

const storyTypes = new Set<HomeBlock["type"]>(["lead", "latest", "picks", "topic"]);

export function resolveHomeBlocks<T extends { id: string | number; isPublished: boolean; isHighlighted: boolean; createdAt: string }>(
  blocks: HomeBlock[], stories: T[], now: number, inTopic: (story: T, block: HomeBlock) => boolean,
  additionalPins: T[] = [],
  topicStories: (block: HomeBlock) => T[] | undefined = () => undefined,
  isEmpty: (block: HomeBlock) => boolean = () => false,
) {
  const seen = new Set<string>();
  const latest = stories.filter((story) => story.isPublished).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  const byId = new Map([...latest, ...additionalPins.filter((story) => story.isPublished)].map((story) => [String(story.id), story]));
  return blocks.flatMap((block) => {
    if (block.hidden || (block.expiresAt && +new Date(block.expiresAt) <= now)) return [];
    const pins = block.pinnedIds.flatMap((id) => {
      const story = byId.get(String(id));
      return story ? [story] : [];
    });
    const feed = block.type === "topic" ? (topicStories(block)?.filter((story) => story.isPublished) ?? latest.filter((story) => inTopic(story, block)))
      : block.type === "picks" ? latest.filter((story) => story.isHighlighted)
        : block.type === "lead" ? [...latest].sort((a, b) => Number(b.isHighlighted) - Number(a.isHighlighted))
          : block.type === "latest" ? latest : [];
    const candidates = [...new Map([...pins, ...feed].map((story) => [String(story.id), story])).values()];
    let selected = candidates.filter((story) => !seen.has(String(story.id))).slice(0, block.limit);
    if (!selected.length && (storyTypes.has(block.type) || isEmpty(block)) && block.fallback === "latest") {
      const fresh = latest.filter((story) => !seen.has(String(story.id)));
      selected = (fresh.length ? fresh : candidates.length ? candidates : latest).slice(0, block.limit);
    }
    for (const story of selected) seen.add(String(story.id));
    return storyTypes.has(block.type) && !selected.length && block.fallback === "hide" ? [] : [{ block, stories: selected }];
  });
}
