import { randomUUID } from "node:crypto";
import type { Request } from "express";
import { Prisma } from "@/generated/prisma/client";
import prisma from "@/utils/prisma";
import { ApiError } from "@/lib/errors";
import { sha256 } from "@/lib/crypto";
import { clock } from "@/lib/clock";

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

export function writeAudit(db: Tx, actorId: number | null, correlationId: string, entry: AuditEntry) {
  return db.auditEvent.create({
    data: {
      ...entry,
      resourceId: entry.resourceId === undefined ? undefined : String(entry.resourceId),
      actorType: actorId === null ? "system" : "user",
      actorId,
      correlationId,
      occurredAt: clock.now(),
    },
  });
}

class DuplicateKey extends Error {}

/**
 * One write: idempotency check, the work, its audit row and outbox row, all in
 * one transaction. `work` parses, checks policy and transitions.
 */
export async function runCommand<T>(
  command: { name: string; actorId: number; input: unknown; ctx: CommandContext },
  work: (tx: Tx) => Promise<{ result: T; audit: AuditEntry }>,
): Promise<T> {
  const { name, actorId, input, ctx } = command;
  const id = ctx.idempotencyKey
    ? { actorId, command: name, key: ctx.idempotencyKey }
    : undefined;
  const requestHash = sha256(JSON.stringify(input) ?? "");
  try {
    return await prisma.$transaction(async (tx) => {
      if (id) {
        const now = clock.now();
        await tx.idempotencyKey.deleteMany({ where: { ...id, expiresAt: { lte: now } } });
        const { count } = await tx.idempotencyKey.createMany({
          data: { ...id, requestHash, expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_MS) },
          skipDuplicates: true,
        });
        if (count === 0) throw new DuplicateKey();
      }
      const { result, audit } = await work(tx);
      await writeAudit(tx, actorId, ctx.correlationId, audit);
      await tx.outboxEvent.create({
        data: {
          type: audit.action,
          aggregateType: audit.resourceType,
          aggregateId: String(audit.resourceId ?? ""),
          payload: { actorId, correlationId: ctx.correlationId },
        },
      });
      if (id) {
        await tx.idempotencyKey.update({
          where: { actorId_command_key: id },
          data: { responseStatus: 200, response: JSON.parse(JSON.stringify(result)) },
        });
      }
      return result;
    });
  } catch (err) {
    if (!(err instanceof DuplicateKey) || !id) throw err;
    const stored = await prisma.idempotencyKey.findUniqueOrThrow({ where: { actorId_command_key: id } });
    if (stored.requestHash !== requestHash) {
      throw new ApiError("CONFLICT", "Idempotency key was already used with different input");
    }
    return stored.response as T;
  }
}
