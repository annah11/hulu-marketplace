import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@mnalesh/database";
import multer from "multer";
import { AppError } from "../common/errors";
import { logger } from "../common/logger";
import { env } from "../config/env";

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") return new AppError(409, "CONFLICT", "A record with these details already exists");
    if (err.code === "P2025") return new AppError(404, "NOT_FOUND", "Resource not found");
    if (err.code === "P2003") return new AppError(422, "INVALID_REFERENCE", "A referenced record does not exist");
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE" ? `Each image must be at most ${env.MAX_UPLOAD_MB} MB` : err.message;
    return new AppError(413, "UPLOAD_REJECTED", message);
  }
  if (err instanceof SyntaxError && "body" in err) return new AppError(400, "INVALID_JSON", "Malformed JSON body");
  if (typeof err === "object" && err && "type" in err && (err as { type: string }).type === "entity.too.large") {
    return new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
  return new AppError(500, "INTERNAL_ERROR", "Something went wrong. Please try again.");
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const appError = toAppError(err);
  if (appError.status >= 500) {
    logger.error({ err, reqId: req.id, path: req.path }, "Unhandled error");
  }
  res.status(appError.status).json({
    success: false,
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details !== undefined ? { details: appError.details } : {}),
      requestId: req.id,
    },
  });
}

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    error: { code: "ROUTE_NOT_FOUND", message: `No route for ${req.method} ${req.path}`, requestId: req.id },
  });
}
