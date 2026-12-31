import { describe, expect, it } from "vitest";
import { ageOnEventDate } from "@/modules/events/dates";
import { calendar, escapeIcs, foldIcs } from "@/modules/events/calendar";

describe("age and calendar dates", () => {
  it("uses the calendar date in Kolkata and waits until the birthday", () => {
    expect(ageOnEventDate("2008-07-04", new Date("2026-07-03T18:29:00Z"))).toBe(17);
    expect(ageOnEventDate("2008-07-04", new Date("2026-07-03T18:30:00Z"))).toBe(18);
    expect(ageOnEventDate("2008-02-29", new Date("2026-02-28T06:00:00Z"))).toBe(17);
    expect(ageOnEventDate("2008-02-29", new Date("2026-03-01T06:00:00Z"))).toBe(18);
  });

  it("escapes TEXT and folds by UTF-8 octets without cutting characters", () => {
    expect(escapeIcs("a,b;c\\d\r\nSTATUS:CONFIRMED\ne")).toBe("a\\,b\\;c\\\\d\\nSTATUS:CONFIRMED\\ne");
    const source = "SUMMARY:" + "प्रतियोगिता 🙂 ".repeat(25);
    const folded = foldIcs(source);
    expect(folded.replace(/\r\n /g, "")).toBe(source);
    expect(folded.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
  });

  it("uses the inclusive local all-day date and exclusive calendar end", () => {
    const event = {
      id: 21, slug: "खेल", title: "खेल", venue: "मैदान", address: "दिल्ली", summary: "दौड़",
      startsAt: new Date("2026-12-30T18:30:00Z"), endsAt: null, allDay: true, state: "CANCELLED",
      publicNote: "बारिश", version: 4, updatedAt: new Date("2026-12-29T17:00:00Z"),
    };
    expect(calendar(event)).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n");
    expect(calendar(event)).toContain("STATUS:CANCELLED\r\n");
    expect(calendar(event)).toContain("SEQUENCE:4\r\n");
    expect(calendar({ ...event, allDay: false })).toContain("DTSTART:20261230T183000Z\r\n");
  });
});
