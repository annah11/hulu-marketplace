/**
 * Response types for the Mnalesh API (`/api/v1`). They mirror what the API returns — see
 * docs/API_DOCUMENTATION.md. Dates arrive as ISO strings.
 */
import type { FulfillmentStatus, OrderStatus, PaginationMeta, PaymentStatus, UserRole } from "@mnalesh/validators";

export type { FulfillmentStatus, OrderStatus, PaginationMeta, PaymentStatus, UserRole };
export type Language = "EN" | "AM";
export type SellerStatus = "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
export type ProductStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  telegramUsername: string | null;
  preferredLanguage: Language;
  avatarUrl: string | null;
  role: UserRole;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  seller?: { id: string; shopName: string; slug: string; status: SellerStatus } | null;
}

export interface Session {
  user: User;
  accessToken: string;
  accessTokenExpiresAt?: string;
  refreshTokenExpiresAt?: string;
}

export interface CategoryRef {
  slug: string;
  nameEn: string;
  nameAm: string;
}

export interface Category extends CategoryRef {
  id: string;
  descriptionEn: string | null;
  descriptionAm: string | null;
  icon: string | null;
  aliases: string[];
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface ProductCard {
  id: string;
  slug: string;
  name: string;
  nameAm: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  currency: string;
  stock: number;
  imageUrl: string | null;
  ratingAverage: number;
  ratingCount: number;
  salesCount: number;
  category: CategoryRef;
  seller: { shopName: string; slug: string; city: string };
  createdAt: string;
}

export interface ProductImage {
  id: string;
  url: string;
  alt: string | null;
  sortOrder: number;
}

export interface Review {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  user: { name: string };
}

export interface ProductDetail {
  id: string;
  slug: string;
  name: string;
  nameAm: string | null;
  description: string;
  descriptionAm: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  currency: string;
  stock: number;
  sku: string | null;
  keywords: string[];
  ratingAverage: number;
  ratingCount: number;
  salesCount: number;
  createdAt: string;
  images: ProductImage[];
  category: CategoryRef & { id: string };
  seller: { id: string; shopName: string; slug: string; city: string; description: string | null; logoUrl: string | null; createdAt: string };
  reviews: Review[];
  related: ProductCard[];
}

export interface Shop {
  id: string;
  shopName: string;
  slug: string;
  description: string | null;
  city: string;
  logoUrl: string | null;
  approvedAt: string | null;
  createdAt: string;
  productCount: number;
  ratingAverage: number;
  ratingCount: number;
  products: ProductCard[];
  productsMeta: PaginationMeta;
}

export interface Suggestions {
  products: { slug: string; name: string; nameAm: string | null; priceCents: number; imageUrl: string | null }[];
  categories: CategoryRef[];
}

export interface CartLine {
  id: string;
  quantity: number;
  product: ProductCard;
  available: boolean;
  exceedsStock: boolean;
  lineTotalCents: number;
}

export interface Cart {
  items: CartLine[];
  itemCount: number;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  freeDeliveryThresholdCents: number;
  currency: string;
}

export interface Address {
  id: string;
  label: string | null;
  fullName: string;
  phone: string;
  city: string;
  subCity: string | null;
  line1: string;
  notes: string | null;
  isDefault: boolean;
}

export interface OrderItem {
  id: string;
  productId: string;
  sellerId: string;
  productName: string;
  productNameAm: string | null;
  imageUrl: string | null;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  fulfillmentStatus: FulfillmentStatus;
  trackingNote: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  review?: { id: string; rating: number } | null;
  seller?: { shopName: string; slug?: string };
  product?: { slug: string };
}

export interface PaymentSummary {
  id: string;
  txRef: string;
  status: PaymentStatus;
  amountCents: number;
  currency: string;
  method: string | null;
  createdAt: string;
  verifiedAt: string | null;
  refundedCents: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  currency: string;
  shippingFullName: string;
  shippingPhone: string;
  shippingCity: string;
  shippingSubCity: string | null;
  shippingLine1: string;
  shippingNotes: string | null;
  buyerNote: string | null;
  paymentDueAt: string | null;
  paidAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  items: OrderItem[];
  payments: PaymentSummary[];
}

export interface PaymentInit {
  alreadyPaid: boolean;
  orderId: string;
  payment?: { txRef: string; status: PaymentStatus; amountCents: number; currency: string; checkoutUrl: string | null };
  paymentStatus?: PaymentStatus;
  orderStatus?: OrderStatus;
}

export interface VerificationOutcome {
  txRef: string;
  orderId: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  outcome: string;
}

export interface WishlistEntry {
  id: string;
  addedAt: string;
  product: ProductCard;
}

export interface PublicSettings {
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  announcementEn: string | null;
  announcementAm: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
}

export interface SellerProfile {
  id: string;
  shopName: string;
  slug: string;
  description: string | null;
  phone: string;
  city: string;
  address: string | null;
  tinNumber: string | null;
  telegramChannel: string | null;
  bankName: string | null;
  bankAccountName: string | null;
  bankAccountNumber: string | null;
  logoUrl: string | null;
  status: SellerStatus;
  reviewNote: string | null;
  approvedAt: string | null;
  createdAt: string;
}
