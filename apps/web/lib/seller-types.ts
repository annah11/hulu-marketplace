import type { FulfillmentStatus, OrderItem, ProductStatus } from "./types";

export interface SellerDashboard {
  revenueCents: number;
  unitsSold: number;
  orderCount: number;
  itemsToFulfil: number;
  products: Partial<Record<ProductStatus, number>>;
  lowStock: { id: string; name: string; stock: number; slug: string }[];
  recentSales: (OrderItem & { order: { orderNumber: string; paidAt: string; id: string } })[];
  salesLast30Days: { day: string; revenueCents: number; orders: number }[];
  topProducts: { productId: string; name: string; units: number; revenueCents: number }[];
}

export interface SellerProductRow {
  id: string;
  slug: string;
  name: string;
  nameAm: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  stock: number;
  sku: string | null;
  status: ProductStatus;
  moderationNote: string | null;
  imageUrl: string | null;
  updatedAt: string;
  category: { nameEn: string; nameAm: string };
}

export interface SellerProductDetail extends Omit<SellerProductRow, "imageUrl" | "category"> {
  description: string;
  descriptionAm: string | null;
  categoryId: string;
  keywords: string[];
  searchAliases: string[];
  images: { id: string; url: string; alt: string | null; sortOrder: number }[];
  category: { id: string; slug: string; nameEn: string; nameAm: string };
  stockMovements: { id: string; delta: number; quantityAfter: number; reason: string; note: string | null; createdAt: string }[];
}

export interface SellerOrder {
  id: string;
  orderNumber: string;
  status: string;
  paidAt: string;
  createdAt: string;
  buyerName: string;
  shipping: { fullName: string; phone: string; city: string; subCity: string | null; line1: string; notes: string | null };
  buyerNote: string | null;
  items: OrderItem[];
  sellerTotalCents: number;
}

export interface SaleRow extends OrderItem {
  order: { id: string; orderNumber: string; paidAt: string; status: string };
}

export type { FulfillmentStatus };
