import { owesMfa, sessionAccess, type Access, type Mfa, type Role } from "./auth-access.ts";
import { loginPath } from "./next-path.ts";

const sections: Record<string, readonly string[]> = {
  "/admin/articles": ["revision.view", "draft.edit", "draft.create"],
  "/admin/inbox": ["submission.manage", "lead.manage"],
  "/admin/editions": ["edition.manage", "extraction.run", "proof.work", "file.manage", "revision.view", "edition.assign", "draft.prepare"],
  "/admin/events": ["event.manage"],
  "/admin/users": ["user.manage"],
  "/admin/directory": ["settings.manage"],
  "/admin/media": ["media.upload"],
  "/admin/checks": ["proof.work"],
  "/admin/changes": ["audit.read"],
  "/admin/restore": ["publication.correct"],
  "/admin/imports": ["edition.manage", "extraction.run", "proof.work"],
};

const pages: Record<string, readonly string[]> = {
  "/admin/articles/:id/revisions": ["revision.view"],
  "/admin/articles/new": ["draft.create"],
  "/admin/articles/bin": ["draft.edit", "article.purge"],
  "/admin/editions/new": ["edition.manage"],
};

const pathname = (path: string) => path.split("?", 1)[0].replace(/\/+$/, "");
const sectionPath = (path: string) => pathname(path).split("/").slice(0, 3).join("/");

export function canOpenAdmin(path: string, role: Role, access: Access): boolean {
  if (!access.staff) return false;
  const permissions = pages[pathname(path).replace(/^\/admin\/articles\/\d+\/revisions$/, "/admin/articles/:id/revisions")] ?? sections[sectionPath(path)];
  return !!permissions && (role === "ADMIN" || permissions.some((key) => access.permissions.includes(key)));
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

  if (pathname(path) === "/admin") {
    const location = firstAdminSection(role, rights);
    return location ? { kind: "redirect", location } : { kind: "forbidden" };
  }
  if (!Object.hasOwn(sections, sectionPath(path))) return { kind: "missing" };
  return { kind: canOpenAdmin(path, role, rights) ? "allow" : "forbidden" };
}
