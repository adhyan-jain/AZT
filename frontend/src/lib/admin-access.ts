import { owesMfa, sessionAccess, type Access, type Mfa, type Role } from "./auth-access.ts";
import { loginPath } from "./next-path.ts";

const sections: Record<string, readonly string[]> = {
  "/admin/articles": ["revision.view", "draft.edit", "draft.create"],
  "/admin/inbox": ["submission.manage", "lead.manage"],
  "/admin/editions": ["edition.manage", "extraction.run", "proof.work", "file.manage", "revision.view", "edition.assign", "draft.prepare"],
  "/admin/events": ["event.manage"],
  "/admin/users": ["user.manage"],
  "/admin/directory": ["settings.manage"],
  "/admin/listings": ["settings.manage"],
  "/admin/subjects": ["settings.manage"],
  "/admin/media": ["site.manage"],
  "/admin/site": ["site.manage"],
  "/admin/pages": ["site.manage"],
  "/admin/collections": ["site.manage"],
  "/admin/galleries": ["site.manage"],
  "/admin/timeline": ["site.manage"],
  "/admin/checks": ["revision.view", "site.manage", "event.manage"],
  "/admin/changes": ["audit.read"],
  "/admin/restore": ["draft.edit", "article.purge", "publication.publish", "publication.correct", "event.manage", "site.manage"],
  "/admin/feed-tokens": ["feed.manage"],
  "/admin/operations": ["ops.manage"],
  "/admin/analytics": ["analytics.aggregate.read"],
  "/admin/imports": ["edition.manage", "extraction.run", "proof.work"],
};

const pages: Record<string, readonly string[]> = {
  "/admin/articles/:id/revisions": ["revision.view"],
  "/admin/articles/new": ["draft.create"],
  "/admin/articles/bin": ["draft.edit", "article.purge"],
  "/admin/editions/new": ["edition.manage"],
};

const menu = [
  { heading: "My Work", links: ["/admin"] },
  { heading: "Stories", links: ["/admin/articles", "/admin/articles/new", "/admin/inbox", "/admin/changes", "/admin/restore"] },
  { heading: "Issues", links: ["/admin/editions", "/admin/editions/new", "/admin/checks"] },
  { heading: "Website", links: ["/admin/site", "/admin/pages", "/admin/collections", "/admin/media", "/admin/galleries", "/admin/timeline", "/admin/events"] },
  { heading: "People", links: ["/admin/directory", "/admin/listings", "/admin/subjects", "/admin/users"] },
  { heading: "System", links: ["/admin/operations", "/admin/analytics", "/admin/feed-tokens"] },
] as const;

export type AdminMenuHref = (typeof menu)[number]["links"][number];

const pathname = (path: string) => path.split("?", 1)[0].replace(/\/+$/, "");
const sectionPath = (path: string) => pathname(path).split("/").slice(0, 3).join("/");

export function canOpenAdmin(path: string, role: Role, access: Access): boolean {
  if (!access.staff) return false;
  if (pathname(path) === "/admin") return true;
  if (["/admin/operations", "/admin/feed-tokens"].includes(sectionPath(path)) && role !== "ADMIN") return false;
  const permissions = pages[pathname(path).replace(/^\/admin\/articles\/\d+\/revisions$/, "/admin/articles/:id/revisions")] ?? sections[sectionPath(path)];
  return !!permissions && (role === "ADMIN" || permissions.some((key) => access.permissions.includes(key)));
}

export function adminMenu(role: Role, access: Access) {
  return menu.map(({ heading, links }) => ({
    heading,
    links: links.filter((href) => canOpenAdmin(href, role, access)),
  })).filter(({ links }) => links.length);
}

export function firstAdminSection(role: Role, access: Access) {
  return Object.keys(sections).find((path) => path !== "/admin/imports" && canOpenAdmin(path, role, access));
}

type Decision =
  | { kind: "allow" | "missing" | "forbidden" | "unavailable" }
  | { kind: "redirect"; location: string };

export function decide(status: number, me: unknown, path: string): Decision {
  if (status === 401) return { kind: "redirect", location: loginPath("/login", path) };
  if (status !== 200) return { kind: "unavailable" };

  const { data, mfa, access } = (me ?? {}) as { data?: { role?: Role }; mfa?: Mfa; access?: Access };
  const role = data?.role;
  if (
    (role !== "ADMIN" && role !== "VIEWER") ||
    typeof mfa?.required !== "boolean" ||
    typeof mfa.enrolled !== "boolean" ||
    typeof mfa.verified !== "boolean" ||
    (access !== undefined &&
      (typeof access?.staff !== "boolean" ||
        !Array.isArray(access.permissions) ||
        !access.permissions.every((key) => typeof key === "string")))
  ) {
    return { kind: "unavailable" };
  }

  if (owesMfa(mfa)) return { kind: "redirect", location: loginPath("/login/mfa", path) };
  const rights = sessionAccess(role, access);
  if (!rights.staff) return { kind: "missing" };

  if (pathname(path) === "/admin") return { kind: "allow" };
  if (!Object.hasOwn(sections, sectionPath(path))) return { kind: "missing" };
  return { kind: canOpenAdmin(path, role, rights) ? "allow" : "forbidden" };
}
