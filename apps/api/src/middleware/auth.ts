import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { db, type UserRole } from "@mnalesh/database";
import { env } from "../config/env";
import { forbidden, unauthorized } from "../common/errors";

export type AuthUser = { id: string; email: string; name: string; role: UserRole };

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthUser;
    /** Raw request body bytes, kept for webhook signature verification. */
    rawBody?: Buffer;
  }
}

const JWT_ISSUER = "mnalesh-api";
const JWT_AUDIENCE = "mnalesh";

export function signAccessToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithm: "HS256",
  });
}

function readBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return null;
  return header.slice(7).trim() || null;
}

async function resolveUser(token: string): Promise<AuthUser> {
  let subject: string;
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ["HS256"],
    });
    if (typeof payload === "string" || !payload.sub) throw new Error("bad payload");
    subject = payload.sub;
  } catch (err) {
    const expired = err instanceof jwt.TokenExpiredError;
    throw unauthorized(expired ? "Your session has expired" : "Invalid access token");
  }
  // Re-read the user on every request so suspensions and role changes apply immediately.
  const user = await db.user.findUnique({
    where: { id: subject },
    select: { id: true, email: true, name: true, role: true, status: true },
  });
  if (!user) throw unauthorized("Account no longer exists");
  if (user.status === "SUSPENDED") throw forbidden("This account has been suspended");
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

/** Require a valid access token. */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = readBearer(req);
  if (!token) throw unauthorized();
  req.user = await resolveUser(token);
  next();
}

/** Attach the user when a valid token is present; continue anonymously otherwise. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = readBearer(req);
  if (token) {
    try {
      req.user = await resolveUser(token);
    } catch {
      // An invalid token on a public route is treated as anonymous.
    }
  }
  next();
}

/** Role guard. Must follow `authenticate`. ADMIN is not implicitly granted — list it explicitly. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
