import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { log } from "@/lib/logger";
import { ApiError } from "@/lib/errors";

export function notFound(req: Request, res: Response, next: NextFunction) {
  next(new ApiError("NOT_FOUND"));
}

function toApiError(err: any): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return new ApiError("VALIDATION", undefined, undefined, details);
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return new ApiError("CONFLICT", "That value already exists", "यह पहले से मौजूद है");
    if (err.code === "P2025") return new ApiError("NOT_FOUND");
    if (err.code === "P2003") return new ApiError("VALIDATION", "A referenced record does not exist");
  }
  if (err instanceof Prisma.PrismaClientValidationError) return new ApiError("VALIDATION");
  // body-parser errors carry a `type` and a 4xx status.
  if (typeof err?.type === "string" && err.status >= 400 && err.status < 500) return new ApiError("VALIDATION");
  return new ApiError("INTERNAL");
}

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(new ApiError("INTERNAL"));
  const apiError = toApiError(err);
  if (apiError.code === "INTERNAL") {
    log("error", "api.request.failed", { method: req.method, route: req.baseUrl + (req.route?.path ?? ""), code: apiError.code });
  }
  res.status(apiError.status).json(apiError.toBody());
}
