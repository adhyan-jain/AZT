import { z } from "zod";
import { assertCan, authorizeStaff } from "@/lib/authorise";
import { clock } from "@/lib/clock";
import { runCommand, type CommandContext, type Tx } from "@/lib/command";
import { claim, complete, enqueue, fail } from "@/jobs/queue";
import type { SessionInfo } from "@/modules/auth/session";
import { can } from "@/policy";
import prisma from "@/utils/prisma";
import { publicStoryWhere } from "@/modules/stories/model";
import { publishedGalleries } from "./queries";
import { activateScheduled, liveRevision } from "./revisions";
import { siteSchemas } from "./schemas";

export function queueLinkCheck(session: SessionInfo, body: unknown, ctx: CommandContext) {
  return runCommand({ name: "site.links.queue", actorId: session.user.id, input: body, ctx,
    authorize: (tx) => authorizeStaff(tx, session, "site.manage"),
  }, async (tx) => {
    z.strictObject({}).parse(body);
    await enqueue(tx, { type: "site.links", dedupeKey: "site.links", createdById: session.user.id, payload: {} });
    return { result: { queued: true }, audit: { action: "site.links.queue", resourceType: "SiteLinkCheck" } };
  });
}

const fixed = new Set(["/", "/articles", "/categories", "/communities", "/localities", "/about", "/archive", "/directory", "/newspapers", "/gallery", "/videos", "/achievements", "/team", "/events", "/events/entry", "/search", "/submit", "/contact", "/correction", "/submission-status", "/advertise", "/login", "/login/mfa", "/invite"]);
const legacyTopics = new Set(["photo-gallery", "video-gallery", "uplabdhiyan"]);

function internalPath(href: string, source: string) {
  const publicOrigin = "https://allzonetimes.com";
  try {
    const base = new URL(source.startsWith("/") ? source : "/", publicOrigin);
    const url = new URL(href, base);
    if (!["http:", "https:"].includes(url.protocol) || !["allzonetimes.com", "www.allzonetimes.com"].includes(url.hostname)) return null;
    return decodeURIComponent(url.pathname).replace(/\/+$/, "") || "/";
  } catch {
    return null;
  }
}

const htmlLinks = (html: unknown) => typeof html === "string" ? [...html.matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)]
  .map((link) => link[1].replace(/&amp;/g, "&")) : [];

export async function checkLinks(tx: Tx) {
  const [revisions, articles, editions, events, collections, galleries, categories] = await Promise.all([
    tx.siteRevision.findMany({ where: liveRevision(), select: { documentKey: true, pageSlug: true, payload: true } }),
    tx.article.findMany({ where: publicStoryWhere, select: { id: true, slug: true, content: true } }),
    tx.edition.findMany({ where: { publication: "LIVE" }, select: { slug: true } }),
    tx.event.findMany({ where: { deletedAt: null, state: { in: ["PUBLISHED", "POSTPONED", "CANCELLED", "COMPLETED"] } }, select: { slug: true } }),
    tx.collection.findMany({ where: { hidden: false }, select: { slug: true, type: true } }),
    tx.gallery.findMany({ where: publishedGalleries, select: { slug: true } }),
    tx.category.findMany({ select: { slug: true } }),
  ]);
  const paths = new Set(fixed);
  const add = (prefix: string, rows: { slug: string }[]) => rows.forEach(({ slug }) => paths.add(`/${prefix}/${slug}`));
  add("articles", articles); add("articles", articles.map(({ id }) => ({ slug: String(id) }))); add("epaper", editions); add("digital-paper", editions); add("topics", collections);
  add("gallery", galleries); add("gallery", collections.filter((row) => row.type === "GALLERY")); add("events", events);
  add("categories", categories); add("pages", revisions.flatMap((row) => row.pageSlug ? [{ slug: row.pageSlug }] : []));
  add("topics", [...legacyTopics].map((slug) => ({ slug })));
  if (editions.length) for (const reader of ["epaper", "digital-paper"]) paths.add(`/${reader}/current`);
  const sources = revisions.flatMap(({ documentKey, pageSlug, payload }) => {
    if (pageSlug || documentKey === "publication") {
      const fields = payload as { body?: string; details?: string };
      return [{ source: pageSlug ? `/pages/${pageSlug}` : "publication", links: htmlLinks(fields.body ?? fields.details) }];
    }
    if (documentKey !== "menus" && documentKey !== "footer") return [];
    return [{ source: documentKey, links: siteSchemas[documentKey].parse(payload).groups.flatMap((group) => group.items.map((item) => item.href)) }];
  });
  sources.push(...articles.map(({ slug, content }) => ({ source: `/articles/${slug}`, links: htmlLinks(content) })));
  let checked = 0;
  const broken: { source: string; href: string }[] = [];
  for (const { source, links } of sources) for (const href of new Set(links)) {
    const path = internalPath(href, source);
    if (!path) continue;
    checked++;
    if (!paths.has(path) && !/^\/about\/[^/]+$/.test(path)) broken.push({ source, href });
  }
  return { checked, broken };
}

export async function runSiteJobs(worker: string) {
  for (;;) {
    const job = await claim(prisma, ["site.activate", "site.links"], worker);
    if (!job) return;
    try {
      if (job.type === "site.activate") await activateScheduled(job, worker);
      else await runCommand({ name: "site.links.execute", actorId: null, input: {}, ctx: { correlationId: `job-${job.id}` } }, async (tx) => {
        assertCan({ type: "job", permissions: ["schedule.execute"] }, "schedule.execute");
        const user = job.createdById && await tx.user.findUnique({ where: { id: job.createdById }, include: { grants: true } });
        const decision = user && { ...user, type: "user" as const, mfaPending: false };
        const allowed = decision && can(decision, "site.manage").allowed;
        const result = allowed
          ? await tx.siteLinkCheck.create({ data: { ...await checkLinks(tx), createdAt: clock.now() } })
          : null;
        if (!(await complete(tx, job.id, worker, allowed ? undefined : "काम माँगने वाले की अनुमति अब नहीं है।"))) throw new Error("lease lost");
        return { result: null, audit: { action: result ? "site.links.complete" : "site.links.skipped", resourceType: "SiteLinkCheck", resourceId: result?.id } };
      });
    } catch {
      await fail(prisma, job.id, worker, "साइट का काम पूरा नहीं हुआ");
    }
  }
}
