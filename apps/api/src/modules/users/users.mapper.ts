import type { SellerProfile, User } from "@mnalesh/database";

/** The only shape of a user ever returned to clients — never includes the password hash. */
export function toPublicUser(user: User, sellerProfile?: Pick<SellerProfile, "id" | "shopName" | "slug" | "status"> | null) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    telegramUsername: user.telegramUsername,
    preferredLanguage: user.preferredLanguage,
    avatarUrl: user.avatarUrl,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    ...(sellerProfile !== undefined
      ? {
          seller: sellerProfile
            ? { id: sellerProfile.id, shopName: sellerProfile.shopName, slug: sellerProfile.slug, status: sellerProfile.status }
            : null,
        }
      : {}),
  };
}

export type PublicUser = ReturnType<typeof toPublicUser>;
