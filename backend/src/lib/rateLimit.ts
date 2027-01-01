import { timingSafeEqual } from "node:crypto";
import { log } from "@/lib/logger";
import { ipKeyGenerator, rateLimit, type Options, type Store } from "express-rate-limit";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { clock } from "@/lib/clock";
import { sha256 } from "@/lib/crypto";

const MINUTE = 60_000;
let lastCleanupMinute: number | undefined;

class PostgresStore implements Store {
  async increment(key: string) {
    const expiresAt = new Date(Number(key.split(":", 1)[0]));
    const now = clock.now();
    const minute = Math.floor(now.getTime() / MINUTE);
    if (lastCleanupMinute !== minute) {
      lastCleanupMinute = minute;
      await prisma.rateLimitCounter.deleteMany({ where: { expiresAt: { lte: now } } });
    }
    const [row] = await prisma.$queryRaw<{ hits: number }[]>`
      INSERT INTO "RateLimitCounter" ("key", "hits", "expiresAt") VALUES (${key}, 1, ${expiresAt})
      ON CONFLICT ("key") DO UPDATE SET "hits" = "RateLimitCounter"."hits" + 1
      RETURNING "hits"`;
    return { totalHits: row.hits, resetTime: expiresAt };
  }

  async decrement(key: string) {
    await prisma.rateLimitCounter.updateMany({ where: { key, hits: { gt: 0 } }, data: { hits: { decrement: 1 } } });
  }

  async resetKey(key: string) {
    await prisma.rateLimitCounter.deleteMany({ where: { key } });
  }
}

export function limitRequests(bucket: string, limit: number, options: Partial<Options> = {}) {
  const { windowMs = MINUTE, keyGenerator = (req) => ipKeyGenerator(req.ip ?? "unknown"), ...rest } = options;
  return rateLimit({
    store: new PostgresStore(),
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    logger: { error: () => log("error", "rate-limit.check.failed"), warn: () => log("warn", "rate-limit.config.warning") },
    ...rest,
    keyGenerator: async (req, res) => {
      // Keep slow responses from discounting a request in the next window.
      const end = (Math.floor(clock.now().getTime() / windowMs) + 1) * windowMs;
      return `${end}:${bucket}:${sha256(`${bucket}:${await keyGenerator(req, res)}`)}`;
    },
    handler: (req, res, next) => next(new ApiError("RATE_LIMITED")),
  });
}

/**
 * Pages are rendered by our own web server, so to the API all their visitors
 * look like one address. It proves who it is with a shared key; without the
 * key set, nobody is exempt.
 */
export function fromWebServer(req: { get(name: string): string | undefined }) {
  const key = process.env.WEB_SERVER_KEY ?? "";
  const sent = req.get("x-web-server-key") ?? "";
  return key.length >= 32 && sent.length === key.length && timingSafeEqual(Buffer.from(sent), Buffer.from(key));
}

export const isRead = (method: string) => method === "GET" || method === "HEAD" || method === "OPTIONS";
