import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { db, type User } from "@mnalesh/database";
import type { z } from "zod";
import type { changePasswordSchema, loginSchema, registerSchema } from "@mnalesh/validators";
import { env } from "../../config/env";
import { conflict, forbidden, unauthorized } from "../../common/errors";
import { randomToken } from "../../common/slug";
import { signAccessToken } from "../../middleware/auth";
import { toPublicUser } from "../users/users.mapper";

const BCRYPT_COST = 12;
/** Pre-computed hash compared when the email is unknown, so response time does not reveal accounts. */
const DUMMY_HASH = bcrypt.hashSync("mnalesh-timing-equaliser", BCRYPT_COST);

export type ClientMeta = { userAgent?: string; ipAddress?: string };

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_COST);
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function issueTokens(user: Pick<User, "id" | "role">, meta: ClientMeta, familyId: string = randomUUID()) {
  const refreshToken = randomToken(48);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  const record = await db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      familyId,
      expiresAt,
      userAgent: meta.userAgent?.slice(0, 300),
      ipAddress: meta.ipAddress,
    },
  });
  return {
    accessToken: signAccessToken(user),
    accessTokenExpiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
    refreshToken,
    refreshTokenExpiresAt: expiresAt,
    refreshTokenId: record.id,
  };
}

export type IssuedSession = Awaited<ReturnType<typeof issueTokens>>;

export async function register(input: z.output<typeof registerSchema>, meta: ClientMeta) {
  const existing = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw conflict("An account with this email already exists", "EMAIL_TAKEN");
  const user = await db.user.create({
    data: {
      email: input.email,
      name: input.name,
      phone: input.phone,
      preferredLanguage: input.preferredLanguage,
      passwordHash: await hashPassword(input.password),
      // Self-registration always creates a buyer. Selling requires an approved seller application.
      role: "BUYER",
    },
  });
  return { user: toPublicUser(user), session: await issueTokens(user, meta) };
}

export async function login(input: z.output<typeof loginSchema>, meta: ClientMeta) {
  const user = await db.user.findUnique({ where: { email: input.email } });
  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) throw unauthorized("Incorrect email or password");
  if (user.status === "SUSPENDED") throw forbidden("This account has been suspended. Contact support.");
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  return { user: toPublicUser(user), session: await issueTokens(user, meta) };
}

/**
 * Rotate a refresh token. Each token is single-use: presenting an already-rotated token is treated
 * as theft and revokes every token in its family (all sessions descended from that login).
 */
export async function refresh(rawToken: string, meta: ClientMeta) {
  const record = await db.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) }, include: { user: true } });
  if (!record) throw unauthorized("Session not found. Please sign in again.");

  if (record.revokedAt) {
    await revokeFamily(record.familyId);
    throw unauthorized("Session was revoked. Please sign in again.");
  }
  if (record.expiresAt < new Date()) throw unauthorized("Session expired. Please sign in again.");
  if (record.user.status === "SUSPENDED") throw forbidden("This account has been suspended");

  // Conditional update guards against two concurrent rotations of the same token.
  const claimed = await db.refreshToken.updateMany({
    where: { id: record.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (claimed.count === 0) {
    await revokeFamily(record.familyId);
    throw unauthorized("Session was revoked. Please sign in again.");
  }
  const session = await issueTokens(record.user, meta, record.familyId);
  await db.refreshToken.update({ where: { id: record.id }, data: { replacedById: session.refreshTokenId } });
  return { user: toPublicUser(record.user), session };
}

async function revokeFamily(familyId: string) {
  await db.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  const record = await db.refreshToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
  if (record) await revokeFamily(record.familyId);
}

export async function changePassword(
  userId: string,
  input: z.output<typeof changePasswordSchema>,
  meta: ClientMeta,
) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw unauthorized("Current password is incorrect");
  }
  await db.$transaction([
    db.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(input.newPassword) } }),
    // Sign out every other device.
    db.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
  ]);
  return { user: toPublicUser(user), session: await issueTokens(user, meta) };
}

export async function verifyPassword(userId: string, password: string): Promise<boolean> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  return Boolean(user && (await bcrypt.compare(password, user.passwordHash)));
}
