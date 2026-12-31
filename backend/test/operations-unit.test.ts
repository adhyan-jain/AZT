import { expect, it } from "vitest";
import { eventInput, normalizeTerm } from "@/modules/analytics/schemas";
import { auditView } from "@/modules/operations/audit";
import { csv } from "@/modules/operations/csv";

it("normalizes empty searches and strips inputs that could contain contacts", () => {
  expect(normalizeTerm("  नगर   सभा ")).toBe("नगर सभा");
  expect(normalizeTerm("लिंक ABＣ")).toBe("लिंक abc");
  expect(normalizeTerm("व्यक्ति@example.invalid")).toBeNull();
  expect(normalizeTerm("१२३ ४५६७")).toBeNull();
  expect(normalizeTerm("10.0.0.1")).toBeNull();
  expect(eventInput.safeParse({ metric: "story_read", storyId: 1, visitor: "private" }).success).toBe(false);
  expect(eventInput.safeParse({ metric: "share", storyId: 1 }).success).toBe(false);
});

it("only projects safe audit fields and handles CSV formulas", () => {
  const row = auditView({
    id: 1, occurredAt: new Date(), action: "user.role", actorId: 2,
    resourceType: "User", resourceId: "private@example.invalid",
    diff: { email: "private@example.invalid", passwordHash: "hidden", status: { from: "ACTIVE", to: "SUSPENDED" },
      role: { from: "private@example.invalid", to: "ADMIN" } },
  });
  expect(row.resourceId).toBeNull();
  expect(row.diff).toEqual({ status: { from: "ACTIVE", to: "SUSPENDED" }, role: { to: "ADMIN" } });
  expect(csv([["=1+1", "A, B", 'a"b']])).toBe('\uFEFF"\'=1+1","A, B","a""b"\r\n');
});
