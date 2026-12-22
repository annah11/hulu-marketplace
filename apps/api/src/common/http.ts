import type { Request, Response } from "express";
import type { PaginationMeta } from "@mnalesh/validators";
import type { z } from "zod";
import { validationError } from "./errors";

/** Send the standard success envelope `{ success: true, data, meta? }`. */
export function ok<T>(res: Response, data: T, options: { status?: number; meta?: PaginationMeta } = {}) {
  res.status(options.status ?? 200).json({ success: true, data, ...(options.meta ? { meta: options.meta } : {}) });
}

export function created<T>(res: Response, data: T) {
  ok(res, data, { status: 201 });
}

function parseWith<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw validationError(
      result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  return result.data;
}

export const parseBody = <S extends z.ZodType>(schema: S, req: Request) => parseWith(schema, req.body ?? {});
export const parseQuery = <S extends z.ZodType>(schema: S, req: Request) => parseWith(schema, req.query);

/** Route params are always strings in Express 5 typings, but guard against arrays anyway. */
export function param(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

export function paginate(page: number, pageSize: number, total: number): PaginationMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
}

export function skipTake(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
