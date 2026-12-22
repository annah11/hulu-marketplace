"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Minus, Plus, ShieldCheck, Store, Truck } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import type { ProductCard, ProductDetail } from "@/lib/types";
import { cn, formatDate, localized } from "@/lib/utils";
import { ProductGrid } from "../product/product-card";
import { ProductImage } from "../product/product-image";
import { WishlistButton } from "../product/wishlist-button";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { PriceTag } from "../ui/price";
import { RatingStars } from "../ui/rating";

function toCard(p: ProductDetail): ProductCard {
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    nameAm: p.nameAm,
    priceCents: p.priceCents,
    compareAtPriceCents: p.compareAtPriceCents,
    currency: p.currency,
    stock: p.stock,
    imageUrl: p.images[0]?.url ?? null,
    ratingAverage: p.ratingAverage,
    ratingCount: p.ratingCount,
    salesCount: p.salesCount,
    category: p.category,
    seller: { shopName: p.seller.shopName, slug: p.seller.slug, city: p.seller.city },
    createdAt: p.createdAt,
  };
}

export function ProductDetailView({ product }: { product: ProductDetail }) {
  const { t, lang } = useI18n();
  const { add, pending } = useCart();
  const router = useRouter();
  const [imageIndex, setImageIndex] = useState(0);
  const [qty, setQty] = useState(1);
  const name = localized(product.name, product.nameAm, lang);
  const altName = lang === "AM" ? product.name : product.nameAm;
  const description = localized(product.description, product.descriptionAm, lang);
  const max = Math.min(product.stock, 99);
  const image = product.images[imageIndex];

  const addToCart = async (thenCheckout = false) => {
    if (await add(toCard(product), qty)) {
      if (thenCheckout) router.push("/cart");
      else toast.success(t("product.added"), { description: name });
    }
  };

  return (
    <div className="container-page py-6 sm:py-8">
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-1">
          <li><Link href="/" className="hover:text-primary">{t("nav.home")}</Link></li>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <li><Link href={`/products?category=${product.category.slug}`} className="hover:text-primary">{localized(product.category.nameEn, product.category.nameAm, lang)}</Link></li>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <li aria-current="page" className="truncate text-foreground">{name}</li>
        </ol>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div>
          <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-surface">
            <ProductImage src={image?.url} alt={image?.alt ?? name} className="h-full w-full" eager />
          </div>
          {product.images.length > 1 && (
            <ul className="mt-3 grid grid-cols-5 gap-2" aria-label="Product images">
              {product.images.map((img, i) => (
                <li key={img.id}>
                  <button type="button" onClick={() => setImageIndex(i)} aria-label={`Image ${i + 1}`} aria-current={i === imageIndex} className={cn("aspect-square w-full overflow-hidden rounded-md border-2", i === imageIndex ? "border-primary" : "border-transparent opacity-70 hover:opacity-100")}>
                    <ProductImage src={img.url} alt="" className="h-full w-full" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <Link href={`/shops/${product.seller.slug}`} className="text-sm font-medium text-primary hover:underline">
            {product.seller.shopName}
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">{name}</h1>
          {altName && <p className="mt-1 text-muted" lang={lang === "AM" ? "en" : "am"}>{altName}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            {product.ratingCount > 0 ? <RatingStars value={product.ratingAverage} count={product.ratingCount} size="md" /> : <span className="text-muted">{t("product.noReviews")}</span>}
            {product.salesCount > 0 && <span className="text-muted">· {product.salesCount} {t("product.sold")}</span>}
          </div>
          <PriceTag cents={product.priceCents} compareAt={product.compareAtPriceCents} size="lg" className="mt-5" />
          <div className="mt-3">
            {product.stock === 0 ? (
              <Badge tone="destructive">{t("product.outOfStock")}</Badge>
            ) : product.stock <= 5 ? (
              <Badge tone="warning">{t("product.onlyLeft", { n: product.stock })}</Badge>
            ) : (
              <Badge tone="success">{t("product.inStock")}</Badge>
            )}
          </div>

          {product.stock > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center rounded-md border border-border-strong" role="group" aria-label={t("product.quantity")}>
                <button type="button" className="p-2.5 disabled:opacity-40" onClick={() => setQty((q) => Math.max(1, q - 1))} disabled={qty <= 1} aria-label="Decrease quantity">
                  <Minus className="h-4 w-4" aria-hidden />
                </button>
                <span className="w-10 text-center font-semibold" aria-live="polite">{qty}</span>
                <button type="button" className="p-2.5 disabled:opacity-40" onClick={() => setQty((q) => Math.min(max, q + 1))} disabled={qty >= max} aria-label="Increase quantity">
                  <Plus className="h-4 w-4" aria-hidden />
                </button>
              </div>
              <Button size="lg" onClick={() => addToCart()} loading={pending} className="flex-1 sm:flex-none">
                {t("product.addToCart")}
              </Button>
              <Button size="lg" variant="secondary" onClick={() => addToCart(true)} disabled={pending}>
                {t("product.buyNow")}
              </Button>
            </div>
          )}
          <WishlistButton productId={product.id} withLabel className="mt-3" />

          <ul className="mt-6 grid gap-3 text-sm sm:grid-cols-2">
            <li className="flex gap-2 rounded-md bg-surface-raised p-3"><ShieldCheck className="h-5 w-5 shrink-0 text-success" aria-hidden />{t("home.trustPay")}</li>
            <li className="flex gap-2 rounded-md bg-surface-raised p-3"><Truck className="h-5 w-5 shrink-0 text-info" aria-hidden />{product.seller.city}</li>
          </ul>

          <section className="mt-8" aria-labelledby="desc">
            <h2 id="desc" className="text-lg font-semibold">{t("product.description")}</h2>
            <p className="mt-2 leading-relaxed whitespace-pre-line text-muted">{description}</p>
          </section>

          <Card className="mt-8 flex items-center gap-4 p-4">
            <span className="rounded-md bg-primary-light p-3 text-primary"><Store className="h-6 w-6" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">{t("product.soldBy")}</p>
              <p className="truncate font-semibold">{product.seller.shopName}</p>
              <p className="text-xs text-muted">{product.seller.city}</p>
            </div>
            <Link href={`/shops/${product.seller.slug}`} className="text-sm font-semibold text-primary hover:underline">{t("product.visitShop")}</Link>
          </Card>
        </div>
      </div>

      <section className="mt-12" aria-labelledby="reviews">
        <h2 id="reviews" className="text-xl font-bold">{t("product.reviews")} {product.ratingCount > 0 && <span className="text-muted">({product.ratingCount})</span>}</h2>
        {product.reviews.length === 0 ? (
          <p className="mt-3 text-muted">{t("product.noReviews")}</p>
        ) : (
          <ul className="mt-4 grid gap-4 md:grid-cols-2">
            {product.reviews.map((r) => (
              <li key={r.id}>
                <Card className="p-4">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{r.user.name}</span>
                    <time className="text-xs text-muted" dateTime={r.createdAt}>{formatDate(r.createdAt, lang)}</time>
                  </div>
                  <RatingStars value={r.rating} className="mt-1" />
                  {r.comment && <p className="mt-2 text-sm text-muted">{r.comment}</p>}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      {product.related.length > 0 && (
        <section className="mt-12" aria-labelledby="related">
          <h2 id="related" className="mb-5 text-xl font-bold">{t("product.related")}</h2>
          <ProductGrid products={product.related.slice(0, 4)} />
        </section>
      )}
    </div>
  );
}
