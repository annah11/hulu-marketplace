import { Router } from "express";
import { z } from "zod";
import { db } from "@mnalesh/database";
import { addressSchema, updateProfileSchema } from "@mnalesh/validators";
import { notFound, unauthorized } from "../../common/errors";
import { created, ok, param, parseBody } from "../../common/http";
import { randomToken } from "../../common/slug";
import { authenticate, currentUser } from "../../middleware/auth";
import { hashPassword, verifyPassword } from "../auth/auth.service";
import { toPublicUser } from "./users.mapper";

export const usersRouter = Router();
usersRouter.use(authenticate);

async function loadMe(userId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    include: { sellerProfile: { select: { id: true, shopName: true, slug: true, status: true } } },
  });
  return toPublicUser(user, user.sellerProfile);
}

usersRouter.get("/me", async (req, res) => {
  ok(res, await loadMe(currentUser(req).id));
});

usersRouter.patch("/me", async (req, res) => {
  const input = parseBody(updateProfileSchema, req);
  await db.user.update({ where: { id: currentUser(req).id }, data: input });
  ok(res, await loadMe(currentUser(req).id));
});

/**
 * Delete account ("Danger Zone"). Orders and payments must remain for accounting, so the account is
 * anonymised and disabled instead of hard-deleted; personal data, addresses, cart and wishlist are removed.
 */
usersRouter.delete("/me", async (req, res) => {
  const { password } = parseBody(z.object({ password: z.string().min(1) }), req);
  const me = currentUser(req);
  if (!(await verifyPassword(me.id, password))) throw unauthorized("Password is incorrect");
  const seller = await db.sellerProfile.findUnique({ where: { userId: me.id }, select: { id: true } });
  await db.$transaction([
    db.address.deleteMany({ where: { userId: me.id } }),
    db.wishlistItem.deleteMany({ where: { userId: me.id } }),
    db.cart.deleteMany({ where: { userId: me.id } }),
    db.refreshToken.deleteMany({ where: { userId: me.id } }),
    ...(seller
      ? [
          db.product.updateMany({ where: { sellerId: seller.id }, data: { status: "ARCHIVED" } }),
          db.sellerProfile.update({ where: { id: seller.id }, data: { status: "SUSPENDED", bankAccountNumber: null, tinNumber: null } }),
        ]
      : []),
    db.user.update({
      where: { id: me.id },
      data: {
        email: `deleted-${me.id}@deleted.mnalesh.invalid`,
        name: "Deleted user",
        phone: null,
        telegramUsername: null,
        avatarUrl: null,
        status: "SUSPENDED",
        passwordHash: await hashPassword(randomToken(32)),
      },
    }),
  ]);
  ok(res, { deleted: true });
});

// ─── Addresses ──────────────────────────────────────────────────────────────

usersRouter.get("/me/addresses", async (req, res) => {
  ok(res, await db.address.findMany({ where: { userId: currentUser(req).id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }));
});

usersRouter.post("/me/addresses", async (req, res) => {
  const userId = currentUser(req).id;
  const input = parseBody(addressSchema, req);
  const isFirst = (await db.address.count({ where: { userId } })) === 0;
  const address = await db.$transaction(async (tx) => {
    if (input.isDefault || isFirst) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.create({ data: { ...input, isDefault: input.isDefault || isFirst, userId } });
  });
  created(res, address);
});

usersRouter.patch("/me/addresses/:id", async (req, res) => {
  const userId = currentUser(req).id;
  const id = param(req, "id");
  const input = parseBody(addressSchema.partial(), req);
  const existing = await db.address.findFirst({ where: { id, userId } });
  if (!existing) throw notFound("Address");
  const address = await db.$transaction(async (tx) => {
    if (input.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.address.update({ where: { id }, data: input });
  });
  ok(res, address);
});

usersRouter.delete("/me/addresses/:id", async (req, res) => {
  const result = await db.address.deleteMany({ where: { id: param(req, "id"), userId: currentUser(req).id } });
  if (result.count === 0) throw notFound("Address");
  ok(res, { deleted: true });
});
