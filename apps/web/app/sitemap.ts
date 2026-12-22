import type { MetadataRoute } from "next";
import { serverGet } from "@/lib/api";
import type { Category, ProductCard } from "@/lib/types";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const [products, categories] = await Promise.all([
    serverGet<ProductCard[]>("/products", { pageSize: 100, sort: "newest" }, 3600),
    serverGet<Category[]>("/categories", undefined, 3600),
  ]);
  const staticPages = ["", "/products", "/sell", "/help", "/terms", "/privacy"].map((p) => ({ url: `${site}${p}`, changeFrequency: "daily" as const }));
  return [
    ...staticPages,
    ...(categories?.data ?? []).map((c) => ({ url: `${site}/products?category=${c.slug}`, changeFrequency: "daily" as const })),
    ...(products?.data ?? []).map((p) => ({ url: `${site}/products/${p.slug}`, lastModified: p.createdAt, changeFrequency: "weekly" as const })),
  ];
}
