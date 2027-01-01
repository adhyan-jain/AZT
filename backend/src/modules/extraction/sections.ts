import { type Tx, writeChange, type CommandContext } from "@/lib/command";
import { ensureStoryTag } from "@/modules/site/commands";

const sections = [
  ["jain-samaj", "जैन समाज"],
  ["agrawal-samaj", "अग्रवाल समाज"],
  ["vaishya-samaj", "वैश्य समाज"],
  ["khandelwal-samaj", "खंडेलवाल समाज"],
  ["anya-samaj", "अन्य समाज"],
  ["janakpuri", "जनकपुरी", "वेस्ट दिल्ली"],
  ["west-delhi", "पश्चिम दिल्ली", "वेस्ट दिल्ली"],
  ["east-delhi", "पूर्वी दिल्ली", "ईस्ट दिल्ली"],
  ["north-delhi", "उत्तरी दिल्ली", "नॉर्थ दिल्ली"],
  ["south-delhi", "दक्षिणी दिल्ली", "साउथ दिल्ली"],
  ["central-delhi", "मध्य दिल्ली", "सेंट्रल दिल्ली"],
  ["ncr", "एनसीआर", "दिल्ली एनसीआर"],
  ["delhi-police", "दिल्ली पुलिस की खबरें", "दिल्ली पुलिस"],
  ["jain-krantikari", "जैन क्रांतिकारी"],
  ["agrawal-krantikari", "अग्रवाल क्रांतिकारी"],
  ["parv-tyohar", "पर्व एवं त्योहार", "पर्व त्यौहार"],
  ["lekh-vichar", "लेख एवं विचार"],
  ["khel-pratiyogita", "बच्चों के लिए खेल प्रतियोगिता"],
  ["uplabdhiyan", "हमारी उपलब्धियां"],
  ["rashifal", "राशिफल"],
  ["vastu", "वास्तुशास्त्र"],
  ["recipe", "स्वाद की दुनिया (रेसिपी)"],
  ["photo-gallery", "फोटो गैलरी"],
  ["video-gallery", "वीडियो गैलरी"],
] as const;

function heading(stats: unknown) {
  const value = (stats as { sectionHeader?: unknown } | null)?.sectionHeader;
  return typeof value === "string" ? value.normalize("NFC").replace(/\s+/gu, " ").trim()
    .replace(/\s*[-–—|(:]?\s*(?:वर्ष\s*)?[12१२][0-9०-९]{3}\s*\)?$/u, "").trim() : "";
}

export async function sectionTagIds(tx: Tx, runId: number, pageNumbers: number[], actorId: number, ctx: CommandContext) {
  const pages = await tx.importPage.findMany({
    where: { runId, pageNumber: { in: pageNumbers }, state: "DONE" },
    select: { stats: true },
  });
  const headers = new Set(pages.map((p) => heading(p.stats)));
  const ids = [];
  for (const [slug, name, alias] of sections) {
    if (!headers.has(name) && !(alias && headers.has(alias))) continue;
    const { tag, created } = await ensureStoryTag(tx, slug, name);
    if (created) await writeChange(tx, actorId, ctx.correlationId, {
      action: "site.tags.save", resourceType: "tags", resourceId: tag.slug, diff: { runId },
    });
    ids.push(tag.id);
  }
  return ids;
}
