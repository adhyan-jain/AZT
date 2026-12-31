import type { Prisma } from "@/generated/prisma/client";
import { clock } from "@/lib/clock";
import { grantedBy, isLive, type Condition, type Grant, type Permission, type UserActor } from "@/policy";

function grants<W>(
  actor: UserActor,
  permissions: Permission[],
  scope: (grant: Grant) => W | undefined,
  condition: (when: Condition, permission: Permission) => W | undefined,
  combine: { all: W; none: W; and: (clauses: W[]) => W; or: (clauses: W[]) => W; not: (clauses: W[]) => W },
): W {
  if (actor.mfaPending || actor.status !== "ACTIVE") return combine.none;
  if (actor.role === "ADMIN") return combine.all;
  const live = actor.grants.filter((g) => isLive(g, clock.now()));
  return combine.or(permissions.map((permission) => {
    const allow: W[] = [];
    const deny: W[] = [];
    for (const grant of live) {
      const match = scope(grant);
      if (!match) continue;
      for (const right of grantedBy(grant)) {
        if (right.permission !== permission) continue;
        if (grant.effect === "DENY") deny.push(match);
        else {
          const when = right.when ? condition(right.when, permission) : match;
          if (when) allow.push(combine.and([match, when]));
        }
      }
    }
    return combine.and([combine.or(allow), ...deny.map((clause) => combine.not([clause]))]);
  }));
}

const predicates = <W>() => ({
  all: { id: { gt: 0 } } as W,
  none: { id: { in: [] } } as W,
  and: (AND: W[]) => ({ AND }) as W,
  or: (OR: W[]) => (OR.length ? { OR } : { id: { in: [] } }) as W,
  not: (NOT: W[]) => ({ NOT }) as W,
});

const numeric = (id: string | null) => id && /^[1-9]\d*$/.test(id) && Number(id) <= 2147483647 ? Number(id) : undefined;

export function storyAssignmentWhere(userId: number): Prisma.ArticleWhereInput {
  return { OR: [
    { assignments: { some: { userId, endedAt: null, user: { status: "ACTIVE" } } } },
    { createdById: userId, workingRevision: { is: { state: { in: ["DRAFT", "CHANGES_REQUESTED"] } } } },
  ] };
}

export function storyAccessWhere(actor: UserActor, permissions: Permission[] = ["revision.view"]) {
  return grants<Prisma.ArticleWhereInput>(actor, permissions, ({ scopeType, scopeId }) => {
    if (scopeType === "GLOBAL") return { id: { gt: 0 } };
    if (scopeType === "CHANNEL") return scopeId === "web" ? { id: { gt: 0 } } : undefined;
    const id = numeric(scopeId);
    if (!id) return undefined;
    if (scopeType === "EDITION") return { edition: { is: { id } } };
    const field = { REGION: "regionIds", COMMUNITY: "communityIds", CATEGORY: "categoryIds" }[scopeType];
    return { workingRevision: { is: { [field]: { has: id } } } };
  }, (when) => {
    if (when === "own") return { createdById: actor.id };
    if (when === "assigned") return storyAssignmentWhere(actor.id);
    return {
      workingRevision: { is: { state: { in: ["DRAFT", "CHANGES_REQUESTED"] } } },
      ...(when === "ownReturned" ? { createdById: actor.id } : {
        assignments: { some: { userId: actor.id, role: "AUTHOR", endedAt: null, user: { status: "ACTIVE" } } },
      }),
    };
  }, predicates<Prisma.ArticleWhereInput>());
}

export const editionViewPermissions = ["revision.view", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare", "edition.assign"] satisfies Permission[];

export function editionAccessWhere(actor: UserActor): Prisma.EditionWhereInput {
  return grants<Prisma.EditionWhereInput>(actor, editionViewPermissions, ({ scopeType, scopeId }) => {
    if (scopeType === "GLOBAL" || (scopeType === "CHANNEL" && scopeId === "web")) return { id: { gt: 0 } };
    const id = numeric(scopeId);
    return scopeType === "EDITION" && id ? { id } : undefined;
  }, (when, permission) => {
    if (when !== "assigned" || permission === "revision.view") return undefined;
    return { OR: [
      { assignments: { some: { userId: actor.id, endedAt: null, user: { status: "ACTIVE" } } } },
      { createdById: actor.id, assignments: { none: {} } },
    ] };
  }, predicates<Prisma.EditionWhereInput>());
}
