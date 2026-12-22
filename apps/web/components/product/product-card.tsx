"use client";

import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import type { ProductCard as ProductCardData } from "@/lib/types";
import { discountPercent, localized } from "@/lib/utils";
import { PriceTag } from "../ui/price";
import { RatingStars } from "../ui/rating";
import { ProductImage } from "./product-image";
import { WishlistButton } from "./wishlist-button";

export function ProductCard({ product }: { product: ProductCardData }) {
  const { t, lang } = useI18n();
  const { add } = useCart();
  const name = localized(product.name, product.nameAm, lang);
  const off = discountPercent(product.priceCents, product.compareAtPriceCents);
  const soldOut = product.stock === 0;

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <Link href={`/products/${product.slug}`} className="relative block aspect-square overflow-hidden bg-surface-raised">
        <ProductImage src={product.imageUrl} alt={name} className="h-full w-full transition duration-300 group-hover:scale-105" />
        {off > 0 && <span className="absolute top-2 left-2 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-white">−{off}%</span>}
        {soldOut && (
          <span className="absolute inset-x-0 bottom-0 bg-secondary/80 py-1 text-center text-xs font-semibold text-white">{t("product.outOfStock")}</span>
        )}
      </Link>
      <WishlistButton productId={product.id} className="absolute top-2 right-2" />
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="truncate text-xs text-muted">{product.seller.shopName}</p>
        <h3 className="line-clamp-2 min-h-[2.5rem] text-sm leading-5 font-semibold">
          <Link href={`/products/${product.slug}`} className="hover:text-primary">
            {name}
          </Link>
        </h3>
        {product.ratingCount > 0 && <RatingStars value={product.ratingAverage} count={product.ratingCount} />}
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <PriceTag cents={product.priceCents} compareAt={product.compareAtPriceCents} size="sm" />
          <button
            type="button"
            disabled={soldOut}
            onClick={async () => {
              if (await add(product)) toast.success(t("product.added"), { description: name });
            }}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary-light text-primary transition hover:bg-primary hover:text-white disabled:opacity-40"
            aria-label={`${t("product.addToCart")}: ${name}`}
          >
            <ShoppingCart className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: ProductCardData[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}
