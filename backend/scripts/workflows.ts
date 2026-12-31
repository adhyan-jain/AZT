import { LISTING_TRANSITIONS } from "../src/lib/machines/directory";
import { ENTRY_TRANSITIONS } from "../src/lib/machines/entry";
import { EVENT_TRANSITIONS } from "../src/lib/machines/event";
import { CANDIDATE_TRANSITIONS, RUN_TRANSITIONS } from "../src/lib/machines/import";
import { FILE_TRANSITIONS, PUBLICATION_TRANSITIONS } from "../src/lib/machines/issue";
import { GALLERY_TRANSITIONS, SITE_TRANSITIONS } from "../src/lib/machines/site";
import { ANNOTATION_TRANSITIONS, ARTICLE_TRANSITIONS, REVISION_TRANSITIONS } from "../src/lib/machines/story";
import { SUBMISSION_TRANSITIONS } from "../src/lib/machines/submission";
import { USER_TRANSITIONS } from "../src/lib/machines/user";
import { ALL_PERMISSIONS, ROLES } from "../src/policy";

const machines = {
  "Issue File": FILE_TRANSITIONS,
  "Issue Publication": PUBLICATION_TRANSITIONS,
  "Import Run": RUN_TRANSITIONS,
  Candidate: CANDIDATE_TRANSITIONS,
  "Story Revision": REVISION_TRANSITIONS,
  "Story Publication": ARTICLE_TRANSITIONS,
  Annotation: ANNOTATION_TRANSITIONS,
  Submission: SUBMISSION_TRANSITIONS,
  Event: EVENT_TRANSITIONS,
  "Event Entry": ENTRY_TRANSITIONS,
  Account: USER_TRANSITIONS,
  Listing: LISTING_TRANSITIONS,
  Gallery: GALLERY_TRANSITIONS,
  "Site Revision": SITE_TRANSITIONS,
};

console.log("# Workflow Reference");
for (const [name, transitions] of Object.entries(machines)) {
  console.log(`\n## ${name}\n\n\`\`\`mermaid\nstateDiagram-v2`);
  for (const [state, destinations] of Object.entries(transitions)) {
    console.log(`  state "${state}" as ${state}`);
    for (const next of destinations as readonly string[]) console.log(`  ${state} --> ${next}`);
  }
  console.log("\`\`\`");
}

const roles = Object.entries(ROLES);
console.log("\n## Role and Action Matrix\n");
console.log("Assigned and own-work conditions apply in addition to the grant's scope. Resource and command guards still apply.\n");
console.log(`| Permission | ${roles.map(([key]) => key).join(" | ")} |`);
console.log(`| --- | ${roles.map(() => "---").join(" | ")} |`);
for (const permission of ALL_PERMISSIONS) {
  const cells = roles.map(([, role]) => {
    const grant = role.grants.find((item) => item.permission === permission);
    return grant ? grant.when ?? "Yes" : "—";
  });
  console.log(`| ${permission} | ${cells.join(" | ")} |`);
}
