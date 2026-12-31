import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { sha256 } from "@/lib/crypto";
import { clock } from "@/lib/clock";
import { notifyAudit } from "@/modules/notifications/commands";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export type Tx = Prisma.TransactionClient;

export interface CommandContext {
  idempotencyKey?: string;
  correlationId: string;
}

export function commandContext(req: Request): CommandContext {
  return {
    idempotencyKey: req.header("idempotency-key")?.slice(0, 200),
    correlationId: req.header("x-request-id")?.slice(0, 200) ?? randomUUID(),
  };
}

export interface AuditEntry {
  action: string;
  resourceType: string;
  resourceId?: string | number;
  reason?: string;
  diff?: Prisma.InputJsonValue;
}

export async function writeAudit(db: Tx, actorId: number | null, correlationId: string, entry: AuditEntry) {
  const event = await db.auditEvent.create({
    data: {
      ...entry,
      resourceId: entry.resourceId === undefined ? undefined : String(entry.resourceId),
      actorType: actorId === null ? "system" : "user",
      actorId,
      correlationId,
      occurredAt: clock.now(),
    },
  });
  await notifyAudit(db, event);
  return event;
}

export async function writeChange(db: Tx, actorId: number | null, correlationId: string, audit: AuditEntry) {
  await writeAudit(db, actorId, correlationId, audit);
  await db.outboxEvent.create({
    data: {
      type: audit.action,
      aggregateType: audit.resourceType,
      aggregateId: String(audit.resourceId ?? ""),
      payload: { actorId, correlationId },
    },
  });
}

/**
 * One write: idempotency check, the work, its audit row and outbox row, all in
 * one transaction. `authorize` runs before work or returning a stored response.
 * Only anonymous counters and heartbeats, which nobody reviews, return `audit: null`.
 */
export async function runCommand<T, A = undefined>(
  command: {
    name: string; actorId: number | null; input: unknown; ctx: CommandContext;
    once?: boolean;
    timeout?: number;
    authorize?: (tx: Tx, replay?: { response: unknown }) => Promise<A>;
  },
  work: (tx: Tx, authorized: A) => Promise<{ result: T; audit: AuditEntry | null; auditActorId?: number | null }>,
): Promise<T> {
  const { name, actorId, input, ctx } = command;
  const id = ctx.idempotencyKey && actorId !== null
    ? { actorId, command: name, key: ctx.idempotencyKey }
    : undefined;
  const requestHash = id ? sha256(JSON.stringify(input) ?? "") : "";
  return prisma.$transaction(async (tx) => {
    let stored: { requestHash: string; response: unknown } | undefined;
    if (id) {
      const now = clock.now();
      await tx.idempotencyKey.deleteMany({ where: { ...id, expiresAt: { lte: now } } });
      const { count } = await tx.idempotencyKey.createMany({
        data: { ...id, requestHash, expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS) },
        skipDuplicates: true,
      });
      if (count === 0) {
        stored = await tx.idempotencyKey.findUniqueOrThrow({ where: { actorId_command_key: id } });
      }
    }
    const authorized = (await command.authorize?.(tx, stored)) as A;
    if (stored) {
      if (stored.requestHash !== requestHash || command.once) {
        throw new ApiError("CONFLICT", "Idempotency key has already been used", "इस अनुरोध की कुंजी पहले इस्तेमाल हो चुकी है");
      }
      return stored.response as T;
    }
    const { result, audit, auditActorId = actorId } = await work(tx, authorized);
    if (audit) await writeChange(tx, auditActorId, ctx.correlationId, audit);
    if (id && !command.once) {
      await tx.idempotencyKey.update({
        where: { actorId_command_key: id },
        data: { responseStatus: 200, response: JSON.parse(JSON.stringify(result)) },
      });
    }
    return result;
  }, { timeout: command.timeout });
}
