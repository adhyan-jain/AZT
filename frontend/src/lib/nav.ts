/**
 * Fallback navigation for the public site and its editors.
 * Every href must resolve to a real page. Items under /topics/ get their landing
 * page from this config (app/(public)/topics/[slug]).
 */
export type NavItem = { label: string; href: string; tag?: string; emptyText?: string };
export type NavGroup = { label: string; items: NavItem[]; fullOnly?: boolean };

/** `label` is shown; `tag` is the Hindi name editors tag stories with. */
const topic = (label: string, slug: string, tag: string, emptyText?: string): NavItem => ({
  label,
  tag,
  href: `/topics/${slug}`,
  emptyText,
});

export const site = {
  name: "ऑल जोन टाइम्स",
  url: process.env.NEXT_PUBLIC_SITE_URL || "https://allzonetimes.com",
  description: "Monthly newspaper for the Jain, Agrawal and Vaishya communities and Janakpuri",
  city: "New Delhi",
  tagline: "Our community's own newspaper",
  frequency: "Monthly",
};

export const issueLinks = {
  current: { label: "Read This Month's Paper", href: "/digital-paper/current" },
  archive: { label: "Read Old Issues", href: "/archive" },
};

export const events: NavItem = { label: "Events", href: "/events" };

export const home: NavItem = { label: "Home", href: "/" };

export const submitNews: NavItem = { label: "Send News", href: "/submit" };
export const advertise: NavItem = { label: "Advertise", href: "/advertise" };
export const contact: NavItem = { label: "Contact Us", href: "/contact" };
export const correction: NavItem = { label: "Report a Correction", href: "/correction" };
export const submissionStatus: NavItem = { label: "Message Status", href: "/submission-status" };

export const navGroups: NavGroup[] = [
  {
    label: "Community",
    items: [
      topic("Jain Samaj", "jain-samaj", "जैन समाज"),
      topic("Agrawal Samaj", "agrawal-samaj", "अग्रवाल समाज"),
      topic("Vaishya Samaj", "vaishya-samaj", "वैश्य समाज"),
      topic("Khandelwal Samaj", "khandelwal-samaj", "खंडेलवाल समाज"),
      topic("Other Communities", "anya-samaj", "अन्य समाज"),
    ],
  },
  {
    label: "Delhi",
    items: [
      topic("Janakpuri", "janakpuri", "जनकपुरी"),
      topic("West Delhi", "west-delhi", "पश्चिम दिल्ली"),
      topic("East Delhi", "east-delhi", "पूर्वी दिल्ली"),
      topic("North Delhi", "north-delhi", "उत्तरी दिल्ली"),
      topic("South Delhi", "south-delhi", "दक्षिणी दिल्ली"),
      topic("Central Delhi", "central-delhi", "मध्य दिल्ली"),
      topic("NCR", "ncr", "एनसीआर"),
      topic("Delhi Police", "delhi-police", "दिल्ली पुलिस की खबरें"),
    ],
  },
  {
    label: "Special",
    items: [
      topic("Jain Revolutionaries", "jain-krantikari", "जैन क्रांतिकारी"),
      topic("Agrawal Revolutionaries", "agrawal-krantikari", "अग्रवाल क्रांतिकारी"),
      topic("Festivals", "parv-tyohar", "पर्व एवं त्योहार"),
      topic("Opinion", "lekh-vichar", "लेख एवं विचार"),
      topic("Kids' Contests", "khel-pratiyogita", "बच्चों के लिए खेल प्रतियोगिता", "No contests announced yet."),
      topic("Achievements", "uplabdhiyan", "हमारी उपलब्धियां"),
    ],
  },
  {
    label: "Lifestyle",
    items: [
      topic("Horoscope", "rashifal", "राशिफल"),
      topic("Vastu", "vastu", "वास्तुशास्त्र"),
      topic("Recipes", "recipe", "स्वाद की दुनिया (रेसिपी)"),
    ],
  },
  {
    label: "Library",
    items: [
      { label: "Monthly Newspaper", href: "/newspapers" },
      { label: "Old Issues", href: "/archive" },
      topic("Photo Gallery", "photo-gallery", "फोटो गैलरी", "No photos published yet."),
      topic("Video Gallery", "video-gallery", "वीडियो गैलरी", "No videos published yet."),
      { label: "Directory", href: "/directory" },
    ],
  },
];

export const aboutGroup: NavGroup = {
  label: "Connect",
  items: [{ label: "About Us", href: "/about" }, submitNews, correction, advertise, contact, submissionStatus],
};

/** Everything in the full menu (brief section 3). */
export const allGroups: NavGroup[] = [
  { label: "Main", items: [home, { label: "Latest News", href: "/articles" }, events] },
  ...navGroups,
  aboutGroup,
];

export const topics = allGroups.flatMap((g) =>
  g.items.filter((i) => i.href.startsWith("/topics/")).map((i) => ({ ...i, slug: i.href.slice(8), group: g.label })),
);

const [main, community, delhi, special, lifestyle, library, connect] = allGroups;
const defaultGroups = [
  { ...main, fullOnly: true }, community, delhi,
  { ...special, items: [...special.items, { label: "Events", href: "/events" }] },
  lifestyle,
  { label: "Photos & Videos", items: library.items.filter(({ href }) => href.includes("gallery")) },
  { label: "About Us", items: [
    connect.items[0], { label: "Our Achievements", href: "/achievements" }, { label: "Our Team", href: "/team" },
    library.items[4], ...connect.items.filter(({ href }) => href === "/advertise" || href === "/contact"),
  ] },
  { ...library, fullOnly: true, items: library.items.slice(0, 2) },
  { ...connect, fullOnly: true, items: connect.items.filter(({ href }) => !["/about", "/contact", "/advertise"].includes(href)) },
].map((group) => ({ ...group, items: group.items.map(({ label, href }) => ({ label, href })) }));

export function menuGroups(groups?: NavGroup[]) {
  const seeded = groups?.length === allGroups.length && groups.every((group, i) =>
    group.label === allGroups[i].label &&
    Boolean(group.fullOnly) === (i === 0 || i === allGroups.length - 1) &&
    group.items.length === allGroups[i].items.length &&
    group.items.every((item, j) => {
      const original = allGroups[i].items[j];
      return item.href === original.href && item.label === original.label;
    }));
  return !groups || seeded ? defaultGroups : groups;
}

const footerGroups = (name: string): NavGroup[] => [
  { label: "Newspaper", items: [issueLinks.current, issueLinks.archive, { label: "Latest News", href: "/articles" }] },
  { label: "About Us", items: [
    { label: name, href: "/about" }, { label: "Our Achievements", href: "/achievements" },
    { label: "Our Team", href: "/team" }, { label: "Directory", href: "/directory" },
  ] },
  { label: "Get in Touch", items: [submitNews, advertise, contact, correction, submissionStatus, { label: "Staff Login", href: "/login" }] },
];

export const defaultFooter = ({ name, description }: Pick<typeof site, "name" | "description">) => ({
  description, groups: footerGroups(name),
});

export function footerDescription(brand: Pick<typeof site, "description">, footer?: { description: string }) {
  const description = footer?.description;
  // The original seeded introduction is publication copy.
  return !description || description === site.description ||
    description === "जैन, अग्रवाल एवं वैश्य समाज और जनकपुरी की खबरों का मासिक समाचार पत्र"
    ? brand.description : description;
}
