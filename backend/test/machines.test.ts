import { expect, it } from "vitest";
import * as enums from "@/generated/prisma/enums";
import { LISTING_TRANSITIONS } from "@/lib/machines/directory";
import { ENTRY_TRANSITIONS } from "@/lib/machines/entry";
import { EVENT_TRANSITIONS } from "@/lib/machines/event";
import { CANDIDATE_TRANSITIONS, RUN_TRANSITIONS } from "@/lib/machines/import";
import { FILE_TRANSITIONS, PUBLICATION_TRANSITIONS } from "@/lib/machines/issue";
import { GALLERY_TRANSITIONS, SITE_TRANSITIONS } from "@/lib/machines/site";
import { ANNOTATION_TRANSITIONS, ARTICLE_TRANSITIONS, REVISION_TRANSITIONS } from "@/lib/machines/story";
import { SUBMISSION_TRANSITIONS } from "@/lib/machines/submission";
import { USER_TRANSITIONS } from "@/lib/machines/user";
import { assertTransition } from "@/lib/machines/transition";
import { ALL_PERMISSIONS, can, ROLES, type Grant, type UserActor } from "@/policy";

function checkMachine<S extends string>(name: string, states: S[], table: Record<S, readonly S[]>) {
  it(`${name} has exactly the database states`, () => {
    expect(Object.keys(table).sort()).toEqual([...states].sort());
    for (const destinations of Object.values<readonly S[]>(table)) {
      expect(destinations.every((state) => states.includes(state))).toBe(true);
    }
  });
  const edges = states.flatMap((from) => states.map((to) => ({ from, to })));
  it.each(edges)(`${name} $from → $to follows its transition table`, ({ from, to }) => {
    const attempt = () => assertTransition(table, from, to);
    if (table[from].includes(to)) expect(attempt).not.toThrow();
    else expect(attempt).toThrow(expect.objectContaining({ code: "ILLEGAL_TRANSITION", details: { from, to } }));
  });
}

checkMachine("listing", Object.values(enums.ListingState), LISTING_TRANSITIONS);
checkMachine("entry", Object.values(enums.EntryState), ENTRY_TRANSITIONS);
checkMachine("event", Object.values(enums.EventState), EVENT_TRANSITIONS);
checkMachine("candidate", Object.values(enums.CandidateState), CANDIDATE_TRANSITIONS);
checkMachine("import", Object.values(enums.ImportRunState), RUN_TRANSITIONS);
checkMachine("file", Object.values(enums.EditionFileState), FILE_TRANSITIONS);
checkMachine("issue publication", Object.values(enums.EditionPublication), PUBLICATION_TRANSITIONS);
checkMachine("gallery", Object.values(enums.GalleryState), GALLERY_TRANSITIONS);
checkMachine("site revision", Object.values(enums.SiteState), SITE_TRANSITIONS);
checkMachine("story annotation", Object.values(enums.AnnotationState), ANNOTATION_TRANSITIONS);
checkMachine("story publication", Object.values(enums.ArticlePublication), ARTICLE_TRANSITIONS);
checkMachine("story revision", Object.values(enums.RevisionState), REVISION_TRANSITIONS);
checkMachine("submission", Object.values(enums.SubmissionState), SUBMISSION_TRANSITIONS);
checkMachine("user", Object.values(enums.UserStatus), USER_TRANSITIONS);

const viewer: UserActor = { type: "user", id: 10, role: "VIEWER", status: "ACTIVE", mfaPending: false, grants: [] };

it.each(ALL_PERMISSIONS)("%s allows its authorized actor and denies an unauthorized actor", (permission) => {
  const readerRight = ROLES.viewer.grants.some((grant) => grant.permission === permission);
  const grant: Grant = { permission, roleKey: null, scopeType: "REGION", scopeId: "1", expiresAt: null, revokedAt: null, effect: "ALLOW" };
  if (permission === "ops.manage" || permission === "feed.manage") {
    expect(can({ ...viewer, role: "ADMIN" }, permission).allowed).toBe(true);
    expect(can({ ...viewer, grants: [grant] }, permission, { regionIds: [1] }).allowed).toBe(false);
    expect(can({ ...viewer, grants: [{ ...grant, scopeType: "GLOBAL", scopeId: null }] }, permission).allowed).toBe(false);
  } else if (readerRight) {
    expect(can(viewer, permission, { ownerId: viewer.id }).allowed).toBe(true);
    expect(can({ ...viewer, grants: [{ ...grant, effect: "DENY" }] }, permission, { ownerId: viewer.id, regionIds: [1] }).allowed).toBe(false);
  } else if (ROLES.website_job.grants.some((right) => right.permission === permission) && permission !== "extraction.run") {
    expect(can({ type: "job", permissions: [permission] }, permission).allowed).toBe(true);
    expect(can({ type: "job", permissions: [] }, permission).allowed).toBe(false);
    expect(can({ ...viewer, grants: [grant] }, permission, { regionIds: [1] }).allowed).toBe(false);
  } else {
    const staff = { ...viewer, grants: [grant] };
    expect(can(staff, permission, { regionIds: [1] }).allowed).toBe(true);
    expect(can(staff, permission, { regionIds: [2] }).allowed).toBe(false);
    expect(can({ ...staff, mfaPending: true }, permission, { regionIds: [1] }).allowed).toBe(false);
  }
});
