import { z } from "zod";
import {
  emailSchema,
  etbToCentsSchema,
  idSchema,
  languageSchema,
  optionalPhoneSchema,
  optionalText,
  paginationSchema,
  passwordSchema,
  phoneSchema,
  requiredText,
  stringListSchema,
} from "./common";

// ─── Auth & profile ─────────────────────────────────────────────────────────

export const registerSchema = z.object({
  name: requiredText(2, 80, "Name"),
  email: emailSchema,
  password: passwordSchema,
  phone: optionalPhoneSchema,
  preferredLanguage: languageSchema.default("EN"),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(256).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordSchema,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    message: "New password must differ from the current password",
    path: ["newPassword"],
  });

export const updateProfileSchema = z.object({
  name: requiredText(2, 80, "Name").optional(),
  phone: optionalPhoneSchema,
  telegramUsername: z
    .string()
    .trim()
    .transform((v) => v.replace(/^@+/, ""))
    .pipe(z.string().regex(/^$|^[A-Za-z0-9_]{5,32}$/, "Telegram usernames are 5–32 letters, digits or _"))
    .optional()
    .transform((v) => (v ? v : undefined)),
  preferredLanguage: languageSchema.optional(),
});

export const addressSchema = z.object({
  label: optionalText(40),
  fullName: requiredText(2, 80, "Full name"),
  phone: phoneSchema,
  city: requiredText(2, 60, "City"),
  subCity: optionalText(60),
  line1: requiredText(3, 200, "Address"),
  notes: optionalText(300),
  isDefault: z.boolean().optional().default(false),
});

// ─── Sellers ────────────────────────────────────────────────────────────────

export const sellerApplicationSchema = z.object({
  shopName: requiredText(2, 80, "Shop name"),
  description: optionalText(1000),
  phone: phoneSchema,
  city: requiredText(2, 60, "City"),
  address: optionalText(200),
  tinNumber: z
    .string()
    .trim()
    .regex(/^$|^\d{10}$/, "TIN must be 10 digits")
    .optional()
    .transform((v) => (v ? v : undefined)),
  telegramChannel: optionalText(64),
  bankName: optionalText(80),
  bankAccountName: optionalText(80),
  bankAccountNumber: z
    .string()
    .trim()
    .regex(/^$|^\d{6,20}$/, "Account number must be 6–20 digits")
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export const updateSellerProfileSchema = sellerApplicationSchema.partial();

export const sellerDecisionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
  note: optionalText(500),
});

// ─── Catalogue ──────────────────────────────────────────────────────────────

export const categorySchema = z.object({
  nameEn: requiredText(2, 60, "English name"),
  nameAm: requiredText(1, 60, "Amharic name"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes")
    .max(60)
    .optional(),
  descriptionEn: optionalText(300),
  descriptionAm: optionalText(300),
  icon: optionalText(40),
  aliases: stringListSchema(30),
  parentId: idSchema.optional().nullable(),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  isActive: z.coerce.boolean().default(true),
});

export const updateCategorySchema = categorySchema.partial();

export const productStatusSchema = z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]);

const productFields = {
  name: requiredText(2, 120, "Product name"),
  nameAm: optionalText(120),
  description: requiredText(10, 5000, "Description"),
  descriptionAm: optionalText(5000),
  categoryId: idSchema,
  price: etbToCentsSchema.refine((v) => v >= 100, "Price must be at least 1 ETB"),
  compareAtPrice: etbToCentsSchema.optional(),
  stock: z.coerce.number().int().min(0).max(1_000_000),
  sku: optionalText(64),
  status: productStatusSchema.default("ACTIVE"),
  keywords: stringListSchema(25),
  searchAliases: stringListSchema(25),
};

export const createProductSchema = z.object(productFields).refine(
  (v) => v.compareAtPrice === undefined || v.compareAtPrice === 0 || v.compareAtPrice > v.price,
  { message: "Compare-at price must be higher than the price", path: ["compareAtPrice"] },
);

export const updateProductSchema = z
  .object({
    ...productFields,
    status: productStatusSchema.optional(),
    keywords: productFields.keywords.optional(),
    searchAliases: productFields.searchAliases.optional(),
    /** Image ids to keep, in display order. Images not listed are deleted. */
    keepImageIds: stringListSchema(10, 64).optional(),
  })
  .partial();

export const stockAdjustmentSchema = z.object({
  /** Either an absolute quantity or a delta must be given. */
  quantity: z.coerce.number().int().min(0).max(1_000_000).optional(),
  delta: z.coerce.number().int().min(-1_000_000).max(1_000_000).optional(),
  note: optionalText(200),
}).refine((v) => (v.quantity === undefined) !== (v.delta === undefined), {
  message: "Provide either quantity or delta",
});

export const productSortSchema = z.enum(["relevance", "newest", "price_asc", "price_desc", "rating", "popular"]);

export const productQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(80).optional(),
  seller: z.string().trim().max(80).optional(),
  minPrice: z.coerce.number().nonnegative().optional(),
  maxPrice: z.coerce.number().nonnegative().optional(),
  inStock: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  sort: productSortSchema.optional(),
});

export const suggestQuerySchema = z.object({
  q: z.string().trim().min(1).max(100),
  limit: z.coerce.number().int().min(1).max(10).default(6),
});

export const synonymSchema = z.object({
  term: requiredText(2, 60, "Term"),
  synonyms: stringListSchema(50).refine((a) => a.length > 0, "Add at least one synonym"),
  isActive: z.boolean().default(true),
});

// ─── Cart & checkout ────────────────────────────────────────────────────────

export const addToCartSchema = z.object({
  productId: idSchema,
  quantity: z.coerce.number().int().min(1).max(99).default(1),
});

export const updateCartItemSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(99),
});

export const mergeCartSchema = z.object({
  items: z.array(addToCartSchema).max(50),
});

export const checkoutSchema = z
  .object({
    addressId: idSchema.optional(),
    shipping: addressSchema.omit({ label: true, isDefault: true }).optional(),
    saveAddress: z.boolean().optional().default(false),
    buyerNote: optionalText(500),
  })
  .refine((v) => Boolean(v.addressId) !== Boolean(v.shipping), {
    message: "Choose a saved address or enter a delivery address",
    path: ["shipping"],
  });

export const cancelOrderSchema = z.object({
  reason: optionalText(300),
});

export const fulfillmentUpdateSchema = z.object({
  status: z.enum(["PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"]),
  trackingNote: optionalText(300),
});

export const reviewSchema = z.object({
  orderItemId: idSchema,
  rating: z.coerce.number().int().min(1).max(5),
  comment: optionalText(1000),
});

// ─── Admin ──────────────────────────────────────────────────────────────────

export const adminListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.string().trim().max(40).optional(),
  role: z.enum(["BUYER", "SELLER", "ADMIN"]).optional(),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(["BUYER", "SELLER", "ADMIN"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
});

export const moderateProductSchema = z.object({
  action: z.enum(["archive", "restore"]),
  note: optionalText(500),
});

export const refundSchema = z.object({
  reason: optionalText(300),
});

export const platformSettingsSchema = z.object({
  deliveryFee: etbToCentsSchema.optional(),
  freeDeliveryThreshold: etbToCentsSchema.optional(),
  announcementEn: optionalText(160),
  announcementAm: optionalText(160),
  supportEmail: z.email().optional(),
  supportPhone: optionalPhoneSchema,
});

// ─── Inferred types ─────────────────────────────────────────────────────────

export type RegisterInput = z.input<typeof registerSchema>;
export type LoginInput = z.input<typeof loginSchema>;
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
export type AddressInput = z.input<typeof addressSchema>;
export type SellerApplicationInput = z.input<typeof sellerApplicationSchema>;
export type CategoryInput = z.input<typeof categorySchema>;
export type CreateProductInput = z.input<typeof createProductSchema>;
export type ProductQuery = z.output<typeof productQuerySchema>;
export type CheckoutInput = z.input<typeof checkoutSchema>;
export type FulfillmentUpdateInput = z.input<typeof fulfillmentUpdateSchema>;
export type ReviewInput = z.input<typeof reviewSchema>;
export type PlatformSettingsInput = z.input<typeof platformSettingsSchema>;
