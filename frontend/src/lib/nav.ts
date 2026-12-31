/**
 * Site navigation. The CMS will replace this object later; keep it plain data.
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
  description: "जैन, अग्रवाल एवं वैश्य समाज और जनकपुरी की खबरों का मासिक समाचार पत्र",
  city: "नई दिल्ली",
  tagline: "समाज का अपना अख़बार",
  frequency: "मासिक",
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
    items: [topic("Janakpuri", "janakpuri", "जनकपुरी"), topic("Delhi Police", "delhi-police", "दिल्ली पुलिस की खबरें")],
  },
  {
    label: "Special",
    items: [
      topic("Jain Revolutionaries", "jain-krantikari", "जैन क्रांतिकारी"),
      topic("Agrawal Revolutionaries", "agrawal-krantikari", "अग्रवाल क्रांतिकारी"),
      topic("Festivals", "parv-tyohar", "पर्व एवं त्योहार"),
      topic("Opinion", "lekh-vichar", "लेख एवं विचार"),
      topic("Kids' Contests", "khel-pratiyogita", "बच्चों के लिए खेल प्रतियोगिता", "अभी कोई प्रतियोगिता घोषित नहीं है।"),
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
      topic("Photo Gallery", "photo-gallery", "फोटो गैलरी", "अभी कोई तस्वीर प्रकाशित नहीं हुई है।"),
      topic("Video Gallery", "video-gallery", "वीडियो गैलरी", "अभी कोई वीडियो प्रकाशित नहीं हुआ है।"),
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
