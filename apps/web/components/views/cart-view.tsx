"use client";

import Link from "next/link";
import { AlertCircle, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useCart } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import type { Cart } from "@/lib/types";
import { localized, money } from "@/lib/utils";
import { ProductImage } from "../product/product-image";
import { Button, buttonClasses } from "../ui/button";
import { Card, PageHeader } from "../ui/card";
import { Skeleton } from "../ui/skeleton";
import { EmptyState } from "../ui/states";

export function OrderSummary({ cart, children }: { cart: Cart; children?: React.ReactNode }) {
  const { t, lang } = useI18n();
  const remaining = cart.freeDeliveryThresholdCents - cart.subtotalCents;
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{t("checkout.summary")}</h2>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between"><dt className="text-muted">{t("cart.subtotal")}</dt><dd className="font-medium">{money(cart.subtotalCents, lang)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">{t("cart.delivery")}</dt><dd className="font-medium">{cart.deliveryFeeCents === 0 ? t("cart.free") : money(cart.deliveryFeeCents, lang)}</dd></div>
        <div className="flex justify-between border-t border-border pt-3 text-base"><dt className="font-semibold">{t("cart.total")}</dt><dd className="font-bold">{money(cart.totalCents, lang)}</dd></div>
      </dl>
      {cart.freeDeliveryThresholdCents > 0 && remaining > 0 && cart.deliveryFeeCents > 0 && (
        <p className="mt-3 rounded-md bg-info-light px-3 py-2 text-xs text-info">{t("cart.freeDeliveryHint", { amount: money(remaining, lang) })}</p>
      )}
      {children && <div className="mt-5 space-y-2">{children}</div>}
    </Card>
  );
}

export function CartView() {
  const { t, lang } = useI18n();
  const { cart, loading, isGuest, setQuantity, remove, clear, pending } = useCart();

  if (loading || !cart) {
    return (
      <div className="container-page py-8">
        <Skeleton className="mb-6 h-9 w-48" />
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]"><Skeleton className="h-64" /><Skeleton className="h-48" /></div>
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="container-page py-8">
        <PageHeader title={t("cart.title")} />
        <EmptyState icon={<ShoppingBag className="h-7 w-7" aria-hidden />} title={t("cart.empty")} description={t("cart.emptyHint")} action={<Link href="/products" className={buttonClasses("primary")}>{t("home.shopNow")}</Link>} />
      </div>
    );
  }

  const blocked = cart.items.some((i) => !i.available || i.exceedsStock);
  return (
    <div className="container-page py-8">
      <PageHeader title={t("cart.title")} description={`${cart.itemCount} ${t("orders.items")}`} action={<Button variant="ghost" size="sm" onClick={() => clear()} disabled={pending}>{t("cart.clear")}</Button>} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <ul className="divide-y divide-border">
            {cart.items.map((line) => {
              const name = localized(line.product.name, line.product.nameAm, lang);
              const max = Math.min(99, Math.max(line.product.stock, 1));
              return (
                <li key={line.id} className="flex gap-4 p-4">
                  <Link href={`/products/${line.product.slug}`} className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-border sm:h-24 sm:w-24">
                    <ProductImage src={line.product.imageUrl} alt={name} className="h-full w-full" />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/products/${line.product.slug}`} className="line-clamp-2 font-semibold hover:text-primary">{name}</Link>
                        <p className="text-xs text-muted">{line.product.seller.shopName}</p>
                      </div>
                      <p className="shrink-0 font-semibold">{money(line.lineTotalCents, lang)}</p>
                    </div>
                    {!line.available ? (
                      <p className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive"><AlertCircle className="h-3.5 w-3.5" aria-hidden />{t("cart.unavailable")}</p>
                    ) : line.exceedsStock ? (
                      <p className="mt-1 flex items-center gap-1 text-xs font-medium text-warning"><AlertCircle className="h-3.5 w-3.5" aria-hidden />{t("cart.exceeds", { n: line.product.stock })}</p>
                    ) : null}
                    <div className="mt-auto flex items-center justify-between pt-2">
                      <div className="inline-flex items-center rounded-md border border-border" role="group" aria-label={`${t("product.quantity")}: ${name}`}>
                        <button type="button" className="p-1.5 disabled:opacity-40" disabled={pending || line.quantity <= 1} onClick={() => setQuantity(line.id, line.quantity - 1)} aria-label="Decrease quantity"><Minus className="h-3.5 w-3.5" aria-hidden /></button>
                        <span className="w-8 text-center text-sm font-semibold">{line.quantity}</span>
                        <button type="button" className="p-1.5 disabled:opacity-40" disabled={pending || line.quantity >= max} onClick={() => setQuantity(line.id, line.quantity + 1)} aria-label="Increase quantity"><Plus className="h-3.5 w-3.5" aria-hidden /></button>
                      </div>
                      <button type="button" onClick={() => remove(line.id)} disabled={pending} className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden />{t("cart.remove")}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
        <div className="lg:sticky lg:top-24">
          <OrderSummary cart={cart}>
            {isGuest ? (
              <Link href="/login?next=/checkout" className={buttonClasses("primary", "lg", "w-full")}>{t("cart.signInToCheckout")}</Link>
            ) : blocked ? (
              <Button size="lg" className="w-full" disabled>{t("cart.checkout")}</Button>
            ) : (
              <Link href="/checkout" className={buttonClasses("primary", "lg", "w-full")}>{t("cart.checkout")}</Link>
            )}
          </OrderSummary>
        </div>
      </div>
    </div>
  );
}
