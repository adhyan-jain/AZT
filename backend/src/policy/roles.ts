import { ALL_PERMISSIONS, Permission } from "./permissions";

// own: the actor created the resource. assigned: the actor is assigned to it.
// ownReturned: own, and still with the author (draft or changes requested).
export type Condition = "own" | "assigned" | "ownReturned" | "assignedReturned";

export interface PresetGrant {
  permission: Permission;
  when?: Condition;
}

const grant = (when: Condition | undefined, ...permissions: Permission[]): PresetGrant[] =>
  permissions.map((permission) => ({ permission, when }));

const PUBLIC: PresetGrant[] = [
  ...grant(undefined, "content.read", "form.submit"),
  ...grant("own", "receipt.read.own"),
];

const JOB_PERMISSIONS: Permission[] = [
  "extraction.run",
  "ocr.run",
  "draft.propose",
  "schedule.execute",
  "preview.generate",
  "search.index",
  "cache.update",
];

export const HUMAN_PERMISSIONS = ALL_PERMISSIONS.filter(
  (permission) => permission === "extraction.run" || !JOB_PERMISSIONS.includes(permission),
);

export const ROLES = {
  public: { label: "Public", labelHi: "पाठक (बिना साइन इन)", grants: PUBLIC },
  viewer: {
    label: "Viewer",
    labelHi: "पाठक",
    grants: [...PUBLIC, ...grant("own", "preference.manage.own")],
  },
  contributor: {
    label: "Contributor",
    labelHi: "योगदानकर्ता",
    grants: [
      ...grant("assigned", "draft.create"),
      ...grant("ownReturned", "draft.edit", "draft.submit"),
      ...grant("assignedReturned", "draft.edit", "draft.submit"),
      ...grant("own", "revision.view"),
      ...grant("assigned", "revision.view"),
      ...grant(undefined, "media.upload"),
    ],
  },
  reviewer: {
    label: "Reviewer / adviser",
    labelHi: "समीक्षक / सलाहकार",
    grants: grant("assigned", "revision.view", "revision.annotate"),
  },
  desk_editor: {
    label: "Desk editor",
    labelHi: "डेस्क संपादक",
    grants: grant(
      "assigned",
      "revision.view",
      "draft.edit",
      "article.assign",
      "article.classify",
      "article.verify",
      "suggestion.resolve",
      "submission.manage",
      "approval.request",
    ).concat(grant(undefined, "event.manage")),
  },
  events_editor: {
    label: "Events editor",
    labelHi: "कार्यक्रम संपादक",
    grants: grant(undefined, "event.manage", "media.upload"),
  },
  site_editor: {
    label: "Site editor",
    labelHi: "वेबसाइट संपादक",
    grants: grant(undefined, "site.manage", "media.upload"),
  },
  intake_editor: {
    label: "Intake editor",
    labelHi: "पाठक-डेस्क संपादक",
    grants: [
      ...grant(undefined, "submission.manage", "draft.create", "media.upload"),
      ...grant("own", "revision.view"),
    ],
  },
  production_operator: {
    label: "Production operator",
    labelHi: "प्रोडक्शन ऑपरेटर",
    grants: [...grant("assigned", "edition.manage", "file.manage", "extraction.run", "proof.work", "draft.prepare"), ...grant("own", "revision.view")],
  },
  publisher: {
    label: "Publisher",
    labelHi: "प्रकाशक",
    // Narrow by channel through the grant's scope.
    grants: grant(
      undefined,
      "revision.view",
      "approval.grant",
      "publication.schedule",
      "publication.publish",
      "publication.correct",
      "publication.withdraw",
    ),
  },
  sales: {
    label: "Sales",
    labelHi: "बिक्री",
    grants: [...grant(undefined, "lead.manage"), ...grant("assigned", "client.manage", "campaign.manage", "sales.report.read")],
  },
  analyst: { label: "Analyst", labelHi: "विश्लेषक", grants: grant(undefined, "analytics.aggregate.read") },
  admin: { label: "Admin", labelHi: "व्यवस्थापक", grants: grant(undefined, ...ALL_PERMISSIONS) },
  website_job: { label: "Website job", labelHi: "स्वचालित कार्य", grants: grant(undefined, ...JOB_PERMISSIONS) },
} as const satisfies Record<string, { label: string; labelHi: string; grants: PresetGrant[] }>;

export type RoleKey = keyof typeof ROLES;

export const isRoleKey = (value: string): value is RoleKey => Object.prototype.hasOwnProperty.call(ROLES, value);

const RESERVED_ROLES = ["public", "viewer", "admin", "website_job"] as const;
export type GrantableRole = Exclude<RoleKey, (typeof RESERVED_ROLES)[number]>;
export const GRANTABLE_ROLES = (Object.keys(ROLES) as RoleKey[]).filter(
  (key): key is GrantableRole => !RESERVED_ROLES.some((reserved) => reserved === key),
);
