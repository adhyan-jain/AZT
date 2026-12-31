/**
 * Site navigation. The CMS will replace this object later; keep it plain data.
 * Every href must resolve to a real page. Items under /topics/ get their landing
 * page from this config (app/(public)/topics/[slug]).
 */
export type NavItem = { label: string; href: string; emptyText?: string };
export type NavGroup = { label: string; items: NavItem[]; fullOnly?: boolean };

const topic = (label: string, slug: string, emptyText?: string): NavItem => ({
  label,
  href: `/topics/${slug}`,
  emptyText,
});

export const site = {
  name: "ऑल जोन टाइम्स",
  url: "https://allzonetimes.com",
  description: "जैन, अग्रवाल एवं वैश्य समाज और जनकपुरी की खबरों का मासिक समाचार पत्र",
  city: "नई दिल्ली",
  tagline: "समाज का अपना अख़बार",
  frequency: "मासिक",
};

export const issueLinks = {
  current: { label: "वर्तमान माह का समाचार पत्र पढ़ें", href: "/digital-paper/current" },
  archive: { label: "पुराने समाचार पत्र पढ़ें", href: "/archive" },
};

export const events: NavItem = { label: "कार्यक्रम", href: "/events" };

export const home: NavItem = { label: "होम", href: "/" };

export const submitNews: NavItem = { label: "समाचार भेजें", href: "/submit" };
export const advertise: NavItem = { label: "विज्ञापन दें", href: "/advertise" };
export const contact: NavItem = { label: "संपर्क करें", href: "/contact" };
export const correction: NavItem = { label: "सुधार बताएँ", href: "/correction" };
export const submissionStatus: NavItem = { label: "संदेश की स्थिति", href: "/submission-status" };

export const navGroups: NavGroup[] = [
  {
    label: "समाज",
    items: [
      topic("जैन समाज", "jain-samaj"),
      topic("अग्रवाल समाज", "agrawal-samaj"),
      topic("वैश्य समाज", "vaishya-samaj"),
      topic("खंडेलवाल समाज", "khandelwal-samaj"),
      topic("अन्य समाज", "anya-samaj"),
    ],
  },
  {
    label: "दिल्ली",
    items: [topic("जनकपुरी", "janakpuri"), topic("दिल्ली पुलिस की खबरें", "delhi-police")],
  },
  {
    label: "विशेष",
    items: [
      topic("जैन क्रांतिकारी", "jain-krantikari"),
      topic("अग्रवाल क्रांतिकारी", "agrawal-krantikari"),
      topic("पर्व एवं त्योहार", "parv-tyohar"),
      topic("लेख एवं विचार", "lekh-vichar"),
      topic("बच्चों के लिए खेल प्रतियोगिता", "khel-pratiyogita", "अभी कोई प्रतियोगिता घोषित नहीं है।"),
      topic("हमारी उपलब्धियां", "uplabdhiyan"),
    ],
  },
  {
    label: "जीवनशैली",
    items: [
      topic("राशिफल", "rashifal"),
      topic("वास्तुशास्त्र", "vastu"),
      topic("स्वाद की दुनिया (रेसिपी)", "recipe"),
    ],
  },
  {
    label: "संग्रह",
    items: [
      { label: "मासिक समाचार पत्र", href: "/newspapers" },
      { label: "पुराने समाचार पत्र", href: "/archive" },
      topic("फोटो गैलरी", "photo-gallery", "अभी कोई तस्वीर प्रकाशित नहीं हुई है।"),
      topic("वीडियो गैलरी", "video-gallery", "अभी कोई वीडियो प्रकाशित नहीं हुआ है।"),
      { label: "निर्देशिका", href: "/directory" },
    ],
  },
];

export const aboutGroup: NavGroup = {
  label: "हमसे जुड़ें",
  items: [{ label: "हमारे बारे में", href: "/about" }, submitNews, correction, advertise, contact, submissionStatus],
};

/** Everything in the full menu (brief section 3). */
export const allGroups: NavGroup[] = [
  { label: "मुख्य", items: [home, { label: "ताजा खबरें", href: "/articles" }, events] },
  ...navGroups,
  aboutGroup,
];

export const topics = allGroups.flatMap((g) =>
  g.items.filter((i) => i.href.startsWith("/topics/")).map((i) => ({ ...i, slug: i.href.slice(8), group: g.label })),
);
