/**
 * Fills the local dev database and bucket with invented content: one admin, a
 * few tags, a live issue and several stories. Safe to run again.
 *
 *   npm run seed:dev
 */
import { createHash, randomUUID } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import bcrypt from "bcrypt";
import sharp from "sharp";
import prisma from "../src/utils/prisma";
import { assertLocalEnv } from "../src/lib/envGuard";
import { s3Bucket, s3Client } from "../src/lib/s3";
import * as issues from "../src/modules/issues/commands";
import { keys } from "../src/modules/issues/model";
import * as stories from "../src/modules/stories/commands";
import { createSession, loadSession, type SessionInfo } from "../src/modules/auth/session";
import { clock } from "../src/lib/clock";

const EMAIL = "admin@example.invalid";
const PASSWORD = "local-only-admin-1";
const ISSUE_SLUG = "namuna-ank";

const ctx = () => ({ correlationId: `seed-${randomUUID()}` });
const put = (Key: string, Body: Buffer, ContentType: string) =>
  s3Client.send(new PutObjectCommand({ Bucket: s3Bucket, Key, Body, ContentType }));

/** A tiny but valid PDF with one line of text per page. */
function pdf(pages: string[]) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  pages.forEach((text, i) => {
    const stream = `BT /F1 24 Tf 60 760 Td (${text}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out);
}

const picture = (width: number, height: number, label: string, background: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${background}"/>` +
        `<text x="50%" y="50%" text-anchor="middle" font-family="sans-serif" font-size="${width / 12}" fill="#222">${label}</text></svg>`,
    ),
  );

/** The 13th that opened the current issue, and the next one, as plain dates. */
function issueDates() {
  const [year, month, day] = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).split("-").map(Number);
  const start = day >= 13 ? month - 1 : month - 2;
  const date = (m: number) => new Date(Date.UTC(year, m, 13)).toISOString().slice(0, 10);
  return { startDate: date(start), endDate: date(start + 1) };
}

const tag = <T>(model: { upsert: (args: any) => Promise<T> }, name: string, slug: string) =>
  model.upsert({ where: { slug }, update: {}, create: { name, slug } });

async function liveIssue(session: SessionInfo) {
  const issue = await issues.createIssue(
    session,
    { title: "नमूना अंक", slug: ISSUE_SLUG, ...issueDates(), issueNo: 1, price: 10 },
    ctx(),
  );
  const texts = ["सामुदायिक भवन में पुस्तकालय खुला", "खेल दिवस पर बच्चों की दौड़", "स्वास्थ्य शिविर में निःशुल्क जाँच"];
  const bytes = pdf(texts.map((_, i) => `Invented sample page ${i + 1}`));
  const file = await prisma.editionFile.create({
    data: {
      editionId: issue.id,
      name: "sample.pdf",
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      state: "READY",
      pageCount: texts.length,
      createdById: session.actor.id,
    },
  });
  await put(keys.source(issue.id, file.id), bytes, "application/pdf");
  for (const [i, textContent] of texts.entries()) {
    const n = i + 1;
    const color = ["#f4e3c1", "#d9e8d0", "#d6e0f0"][i];
    for (const [kind, width] of [["preview", 1000], ["thumb", 240]] as const) {
      const jpg = await picture(width, Math.round(width * 1.414), `Page ${n}`, color).jpeg().toBuffer();
      await put(keys.page(issue.id, file.id, n, kind), jpg, "image/jpeg");
    }
    await prisma.editionPage.create({
      data: { fileId: file.id, pageNumber: n, widthPt: 595, heightPt: 842, textContent: textContent.normalize("NFC"), state: "READY" },
    });
  }
  const { version } = await prisma.edition.findUniqueOrThrow({ where: { id: issue.id } });
  await issues.approveIssue(
    session,
    issue.id,
    { fileId: file.id, sha256: file.sha256, clearedWholeFile: true, expectedVersion: version },
    ctx(),
  );
  await issues.releaseIssue(session, issue.id, {}, ctx());
  return { editionId: issue.id, fileId: file.id };
}

/** An extraction as the worker would leave it, to try the proof desk on. */
async function proofRun(actorId: number) {
  const issue = await prisma.edition.findUnique({ where: { slug: ISSUE_SLUG } });
  if (!issue?.liveFileId || (await prisma.importRun.count({ where: { editionFileId: issue.liveFileId } }))) return;
  const run = await prisma.importRun.create({
    data: {
      editionFileId: issue.liveFileId,
      state: "REVIEW_READY",
      engineVersion: "seed",
      createdById: actorId,
      pages: { createMany: { data: [1, 2, 3].map((pageNumber) => ({ pageNumber, state: "DONE" as const })) } },
    },
  });

  type Block = [role: "HEADLINE" | "DECK" | "BYLINE" | "BODY", text: string, bbox: number[]];
  const flag = (code: string, message: string, messageHi: string) => ({ code, message, messageHi });
  const items = [
    {
      page: 1,
      kind: "STORY" as const,
      title: "पार्क में नए झूले लगे",
      byline: "नमूना संवाददाता",
      confidence: 0.94,
      blocks: [
        ["HEADLINE", "पार्क में नए झूले लगे", [0.06, 0.08, 0.6, 0.14]],
        ["DECK", "बच्चों के लिए तीन नए झूले", [0.06, 0.15, 0.6, 0.18]],
        ["BYLINE", "नमूना संवाददाता", [0.06, 0.19, 0.3, 0.21]],
        ["BODY", "यह एक काल्पनिक खबर है।\n\nमोहल्ले के पार्क में इस सप्ताह नए झूले लगाए गए।", [0.06, 0.22, 0.6, 0.45]],
      ] as Block[],
    },
    {
      page: 1,
      kind: "AD" as const,
      state: "EXCLUDED" as const,
      confidence: 0.88,
      flags: [flag("AD", "Looks like an advertisement", "विज्ञापन लगता है")],
      blocks: [["BODY", "काल्पनिक मिठाई भंडार", [0.64, 0.08, 0.94, 0.4]]] as Block[],
    },
    {
      page: 1,
      kind: "UNCERTAIN" as const,
      confidence: 0.41,
      flags: [flag("LOW_CONFIDENCE", "The text was hard to read", "पाठ पढ़ने में कठिनाई हुई")],
      blocks: [["BODY", "बैठक रविवार को होगी", [0.06, 0.55, 0.45, 0.62]]] as Block[],
    },
    {
      page: 2,
      kind: "STORY" as const,
      state: "VERIFIED" as const,
      title: "पुस्तक मेले की तैयारी शुरू",
      confidence: 0.97,
      blocks: [
        ["HEADLINE", "पुस्तक मेले की तैयारी शुरू", [0.08, 0.1, 0.92, 0.17]],
        ["BODY", "यह एक काल्पनिक खबर है। आयोजकों ने जगह तय कर ली है।", [0.08, 0.2, 0.5, 0.5]],
      ] as Block[],
    },
    {
      page: 3,
      kind: "NOTICE" as const,
      title: "आवश्यक सूचना",
      confidence: 0.72,
      blocks: [["BODY", "पानी की आपूर्ति सोमवार सुबह बंद रहेगी (काल्पनिक सूचना)।", [0.1, 0.6, 0.9, 0.72]]] as Block[],
    },
  ];
  for (const [order, { page, blocks, ...item }] of items.entries()) {
    await prisma.candidate.create({
      data: {
        ...item,
        order,
        runId: run.id,
        blocks: {
          createMany: {
            data: blocks.map(([role, text, bbox], i) => ({ role, text, bbox, pageNumber: page, order: i })),
          },
        },
      },
    });
  }
  console.log(`Seeded extraction run ${run.id} on file ${issue.liveFileId} (5 items to proof).`);
}

async function main() {
  assertLocalEnv(); // refuses production and non-local hosts

  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const user = await prisma.user.upsert({
    where: { email: EMAIL },
    update: { passwordHash, role: "ADMIN", status: "ACTIVE" },
    create: { email: EMAIL, name: "नमूना व्यवस्थापक", passwordHash, role: "ADMIN", emailVerifiedAt: new Date() },
  });


  if (await prisma.edition.findUnique({ where: { slug: ISSUE_SLUG } })) {
    console.log("Demo content is already there.");
  } else {
    const { token, session: temporary } = await createSession(prisma, user.id);
    try {
      await prisma.session.update({ where: { id: temporary.id }, data: { mfaVerifiedAt: clock.now() } });
      const session = await loadSession(token);
      if (!session) throw new Error("Could not open the local seed session");
      await seedContent(session);
    } finally {
      await prisma.session.delete({ where: { id: temporary.id } });
    }
  }
  await proofRun(user.id);
  console.log(`Admin login: ${EMAIL} / ${PASSWORD}`);
}

async function seedContent(session: SessionInfo) {
  const region = await tag(prisma.region, "पूर्वी दिल्ली", "purvi-dilli");
  const community = await tag(prisma.community, "नमूना समाज", "namuna-samaj");
  const culture = await tag(prisma.category, "संस्कृति", "sanskriti");
  const sport = await tag(prisma.category, "खेल", "khel");
  const { editionId, fileId } = await liveIssue(session);

  const image = `${randomUUID()}.webp`;
  await put(`media/${image}`, await picture(1200, 800, "Sample", "#e8d5c4").webp().toBuffer(), "image/webp");

  const items = [
    { title: "सामुदायिक भवन में नया पुस्तकालय", category: culture.id, state: "live", highlight: true, page: 1 },
    { title: "खेल दिवस पर बच्चों की दौड़", category: sport.id, state: "live", page: 2 },
    { title: "स्वास्थ्य शिविर में सौ लोगों की जाँच", category: culture.id, state: "live", page: 3 },
    { title: "श्री अग्रवाल ने पौधारोपण अभियान शुरू किया", category: culture.id, state: "live" },
    { title: "बाल कवि सम्मेलन की तैयारी", category: culture.id, state: "review" },
    { title: "मोहल्ले की सफ़ाई पर बैठक", category: sport.id, state: "draft" },
  ];
  for (const [i, item] of items.entries()) {
    const story = await stories.createStory(
      session,
      {
        title: item.title,
        excerpt: `${item.title}: यह एक काल्पनिक खबर है।`,
        content: `<p>${item.title}। यह केवल जाँच के लिए लिखी गई काल्पनिक खबर है।</p><h2>आगे क्या</h2><p>आयोजकों ने अगले महीने फिर मिलने की बात कही।</p>`,
        author: "नमूना संवाददाता",
        featuredImage: i % 2 ? "" : `/api/media/${image}`,
        imageAlt: i % 2 ? "" : "काल्पनिक तस्वीर",
        regionIds: [region.id],
        communityIds: [community.id],
        categoryIds: [item.category],
        editionId: item.page ? editionId : null,
        pdfPageNumber: item.page ?? null,
        isHighlighted: item.highlight ?? false,
      },
      ctx(),
    );
    if (item.state === "review") await stories.submit(session, story.id, {}, ctx());
    if (item.state !== "live") continue;
    if (item.page) {
      await stories.setPages(session, story.id, { links: [{ editionFileId: fileId, pageNumber: item.page }] }, ctx());
    }
    await stories.publishNow(session, story.id, {}, ctx());
  }
  console.log("Seeded 1 live issue (3 pages) and 6 stories (4 live, 1 in review, 1 draft).");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
