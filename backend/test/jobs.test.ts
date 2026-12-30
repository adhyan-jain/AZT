import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clock } from "@/lib/clock";
import { BACKOFF_MS, cancel, claim, complete, enqueue, fail, heartbeat, LEASE_MS, reap } from "@/jobs/queue";
import { prisma, resetDb } from "./helpers";

const T0 = new Date("2026-03-01T00:00:00Z");
let now = T0;
const advance = (ms: number) => (now = new Date(now.getTime() + ms));

beforeEach(async () => {
  await resetDb();
  now = T0;
  vi.spyOn(clock, "now").mockImplementation(() => now);
});
afterEach(() => vi.restoreAllMocks());

const add = (dedupeKey = "k", runAfter?: Date) =>
  enqueue(prisma, { type: "t", dedupeKey, payload: { fileId: 1 }, runAfter });
const row = () => prisma.job.findUniqueOrThrow({ where: { dedupeKey: "k" } });

describe("job queue", () => {
  it("claims a due job once, even under concurrency", async () => {
    await add("k", new Date(T0.getTime() + 1000));
    expect(await claim(prisma, ["t"], "a")).toBeNull();
    advance(1000);
    const claimed = await Promise.all(["a", "b", "c"].map((w) => claim(prisma, ["t"], w)));
    expect(claimed.filter(Boolean)).toHaveLength(1);
    expect(await row()).toMatchObject({ status: "RUNNING", attempts: 1, payload: { fileId: 1 } });
    expect((await row()).leaseUntil).toEqual(new Date(now.getTime() + LEASE_MS));
    expect(await claim(prisma, ["other"], "d")).toBeNull();
  });

  it("lets only the lease owner heartbeat, complete or fail", async () => {
    await add();
    const job = (await claim(prisma, ["t"], "a"))!;
    advance(LEASE_MS - 1);
    expect(await heartbeat(prisma, job.id, "a")).toBe(true);
    advance(LEASE_MS - 1);
    expect(await claim(prisma, ["t"], "b")).toBeNull();
    advance(2);
    expect((await claim(prisma, ["t"], "b"))?.id).toBe(job.id);
    expect(await heartbeat(prisma, job.id, "a")).toBe(false);
    expect(await complete(prisma, job.id, "a")).toBe(false);
    expect(await fail(prisma, job.id, "a", "late")).toBe(false);
    expect(await complete(prisma, job.id, "b")).toBe(true);
    expect((await row()).status).toBe("SUCCEEDED");
  });

  it("backs off 30 s x 2^attempts and ends DEAD", async () => {
    await add();
    await prisma.job.updateMany({ data: { maxAttempts: 2 } });
    const job = (await claim(prisma, ["t"], "a"))!;
    await fail(prisma, job.id, "a", "boom");
    expect((await row()).runAfter).toEqual(new Date(now.getTime() + BACKOFF_MS * 2));
    expect(await claim(prisma, ["t"], "a")).toBeNull();
    advance(BACKOFF_MS * 2);
    await claim(prisma, ["t"], "a");
    await fail(prisma, job.id, "a", "boom again");
    expect(await row()).toMatchObject({ status: "DEAD", lastError: "boom again" });
  });

  it("reaps a job whose last attempt never reported", async () => {
    await add();
    await prisma.job.updateMany({ data: { maxAttempts: 1 } });
    await claim(prisma, ["t"], "a");
    advance(LEASE_MS + 1);
    expect(await claim(prisma, ["t"], "b")).toBeNull();
    await reap(prisma);
    expect((await row()).status).toBe("DEAD");
  });

  it("re-queues by dedupeKey, but never steals a running job", async () => {
    await add();
    const job = (await claim(prisma, ["t"], "a"))!;
    await add();
    expect((await row()).status).toBe("RUNNING");
    await complete(prisma, job.id, "a");
    await add();
    expect(await row()).toMatchObject({ id: job.id, status: "QUEUED", attempts: 0, finishedAt: null });
    await cancel(prisma, "k");
    expect((await row()).status).toBe("CANCELLED");
    expect(await prisma.job.count()).toBe(1);
  });
});
