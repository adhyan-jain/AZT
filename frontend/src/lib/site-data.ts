export interface DirectoryPdf {
  id: string;
  title: string;
  subtitle: string;
  pdfUrl: string;
  publishedAt: string;
}

export interface LeadershipProfile {
  slug: string;
  title: string;
  name: string;
  designation: string;
  summary: string;
  story: string;
  responsibilities: string[];
  contact: string;
}

export const directoryPdfs: DirectoryPdf[] = [
  {
    id: "dir-1",
    title: "Digital Paper Directory - Jaipur Edition",
    subtitle: "City desk contacts, circulation, and bureau map",
    pdfUrl: "/uploads/pdfs/azt-directory-jaipur.pdf",
    publishedAt: "2026-05-01",
  },
  {
    id: "dir-2",
    title: "Digital Paper Directory - Regional Edition",
    subtitle: "District correspondents and regional desk contacts",
    pdfUrl: "/uploads/pdfs/azt-directory-regional.pdf",
    publishedAt: "2026-04-15",
  },
  {
    id: "dir-3",
    title: "Digital Paper Directory - Community Edition",
    subtitle: "Community reporters and public engagement contacts",
    pdfUrl: "/uploads/pdfs/azt-directory-community.pdf",
    publishedAt: "2026-03-20",
  },
];

export const leadershipProfiles: LeadershipProfile[] = [
  {
    slug: "editor",
    title: "Editor",
    name: "राजेश शर्मा",
    designation: "Editor-in-Chief, Delhi NCR Desk",
    summary:
      "The editorial compass of All Zone Times, responsible for standards, tone, and daily news judgment.",
    story:
      "राजेश शर्मा ने शुरुआत एक छोटे district bulletin से की और स्थानीय reporting के स्तर से ऊपर उठकर Delhi NCR desk तक अपनी यात्रा बनाई। उनका मानना है कि newspaper सिर्फ खबर नहीं, public record होता है. Their newsroom leadership has shaped All Zone Times into a lean, disciplined and reader-first publication.",
    responsibilities: [
      "Editorial line and final story approval",
      "Breaking news judgment and newsroom coordination",
      "Public interest, accuracy, and corrections",
    ],
    contact: "editor@allzonetimes.com",
  },
  {
    slug: "chief-editor",
    title: "Chief Editor",
    name: "पूजा चौधरी",
    designation: "Chief Editor",
    summary:
      "Leads long-form reporting, special coverage, and newspaper-wide story planning.",
    story:
      "पूजा चौधरी ने investigative and long-form reporting के साथ newsroom को depth दी। उन्होंने local issues, women-centric stories and governance coverage को मजबूत किया. Her focus is to keep the paper sharp, balanced and deeply connected to everyday life.",
    responsibilities: [
      "Story planning and feature direction",
      "Special issues and monthly cover stories",
      "Editorial quality and narrative structure",
    ],
    contact: "chiefeditor@allzonetimes.com",
  },
  {
    slug: "advisor",
    title: "Advisor",
    name: "अब्दुल रहमान",
    designation: "Senior Advisor",
    summary:
      "Guides the publication with institutional memory, ethics, and community trust.",
    story:
      "अब्दुल रहमान दशकों से journalism और public communication के मैदान में सक्रिय रहे हैं। उनकी सलाह newsroom को balance, context और civility देती है. He helps All Zone Times stay grounded while it grows.",
    responsibilities: [
      "Ethical guidance and newsroom review",
      "Institutional relationships and public trust",
      "Long-term strategic perspective",
    ],
    contact: "advisor@allzonetimes.com",
  },
  {
    slug: "publisher",
    title: "Publisher",
    name: "नीरज मीणा",
    designation: "Publisher & Operations Head",
    summary:
      "Handles circulation, distribution, product rollout, and publication operations.",
    story:
      "नीरज मीणा ने print production, distribution logistics और reader reach को एक service layer की तरह डिजाइन किया. He connects editorial ambition with actual delivery, ensuring the paper lands in the right hands on time.",
    responsibilities: [
      "Distribution and circulation planning",
      "Publication workflow and release timing",
      "Partnerships and operational coordination",
    ],
    contact: "publisher@allzonetimes.com",
  },
];
