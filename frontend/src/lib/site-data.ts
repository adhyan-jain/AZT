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
      "Rajesh Sharma began with a small district bulletin and built his path upward from local reporting to leading the Delhi NCR desk. He believes a newspaper is not just news — it is a public record. Their newsroom leadership has shaped All Zone Times into a lean, disciplined and reader-first publication.",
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
      "Pooja Chaudhary brought depth to the newsroom through investigative and long-form reporting. She strengthened coverage of local issues, women-centric stories, and governance. Her focus is to keep the paper sharp, balanced and deeply connected to everyday life.",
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
      "Abdul Rahman has been active in journalism and public communication for decades. His guidance brings balance, context, and civility to the newsroom. He helps All Zone Times stay grounded while it grows.",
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
      "Neeraj Meena designed print production, distribution logistics, and reader reach as a service layer. He connects editorial ambition with actual delivery, ensuring the paper lands in the right hands on time.",
    responsibilities: [
      "Distribution and circulation planning",
      "Publication workflow and release timing",
      "Partnerships and operational coordination",
    ],
    contact: "publisher@allzonetimes.com",
  },
];
