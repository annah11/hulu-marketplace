"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Package, ShoppingBag, Truck } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { SellerDashboard } from "@/lib/seller-types";
import { formatDate, money } from "@/lib/utils";
import { buttonClasses } from "@/components/ui/button";
import { Card, CardHeader, PageHeader, StatCard } from "@/components/ui/card";
import { ColumnChart } from "@/components/ui/column-chart";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { useSellerProfile } from "@/components/seller/seller-shell";

export default function SellerDashboardPage() {
  const { lang } = useI18n();
  const profile = useSellerProfile();
  const dash = useQuery({ queryKey: ["seller", "dashboard"], queryFn: () => api<SellerDashboard>("/seller/dashboard") });

  return (
    <>
      <PageHeader
        title={profile.data?.shopName ?? "Overview"}
        description="Your shop at a glance. Only paid orders count towards revenue."
        action={
          <>
            {profile.data && <Link href={`/shops/${profile.data.slug}`} className={buttonClasses("outline", "sm")}>View shop</Link>}
            <Link href="/seller/products/new" className={buttonClasses("primary", "sm")}>Add product</Link>
          </>
        }
      />
      {dash.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : dash.isError || !dash.data ? (
        <ErrorState error={dash.error} onRetry={() => dash.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Revenue (paid)" value={money(dash.data.revenueCents, lang)} icon={<Banknote className="h-4 w-4" />} />
            <StatCard label="Orders" value={dash.data.orderCount} hint={`${dash.data.unitsSold} units sold`} icon={<ShoppingBag className="h-4 w-4" />} />
            <StatCard label="To fulfil" value={dash.data.itemsToFulfil} hint={dash.data.itemsToFulfil ? <Link href="/seller/orders" className="text-primary hover:underline">Open orders →</Link> : "All caught up"} icon={<Truck className="h-4 w-4" />} />
            <StatCard label="Active products" value={dash.data.products.ACTIVE ?? 0} hint={`${dash.data.products.DRAFT ?? 0} drafts · ${dash.data.products.ARCHIVED ?? 0} archived`} icon={<Package className="h-4 w-4" />} />
          </div>
          <Card className="p-5">
            <ColumnChart
              title="Revenue, last 30 days (ETB)"
              axisDivisor={100}
              format={(v) => money(v, lang)}
              data={dash.data.salesLast30Days.map((d) => ({ key: d.day, label: formatDate(d.day, lang).replace(/ \d{4}$/, ""), value: d.revenueCents, detail: `${d.orders} order${d.orders === 1 ? "" : "s"}` }))}
            />
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Recent sales" action={<Link href="/seller/sales" className="text-sm font-semibold text-primary hover:underline">All sales</Link>} />
              {dash.data.recentSales.length === 0 ? (
                <p className="p-5 text-sm text-muted">No paid orders yet.</p>
              ) : (
                <ul className="divide-y divide-border">
                  {dash.data.recentSales.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{s.quantity} × {s.productName}</p>
                        <p className="text-xs text-muted">#{s.order.orderNumber} · {formatDate(s.order.paidAt, lang)}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2"><StatusBadge status={s.fulfillmentStatus} /><span className="font-semibold">{money(s.lineTotalCents, lang)}</span></div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-6">
              <Card>
                <CardHeader title="Low stock" description="Active products with 5 or fewer left" />
                {dash.data.lowStock.length === 0 ? (
                  <p className="p-5 text-sm text-muted">Stock levels look healthy.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {dash.data.lowStock.map((p) => (
                      <li key={p.id} className="flex items-center justify-between px-5 py-3 text-sm">
                        <Link href={`/seller/products/${p.id}`} className="truncate font-medium hover:text-primary">{p.name}</Link>
                        <span className={p.stock === 0 ? "inline-flex items-center gap-1 font-semibold text-destructive" : "font-semibold text-warning"}>
                          {p.stock === 0 && <AlertTriangle className="h-3.5 w-3.5" aria-hidden />}{p.stock} left
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card>
                <CardHeader title="Top products" />
                {dash.data.topProducts.length === 0 ? (
                  <p className="p-5 text-sm text-muted">No sales yet.</p>
                ) : (
                  <ol className="divide-y divide-border">
                    {dash.data.topProducts.map((p, i) => (
                      <li key={p.productId} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                        <span className="truncate"><span className="mr-2 text-subtle">{i + 1}.</span>{p.name}</span>
                        <span className="shrink-0 text-muted">{p.units} sold · <strong className="text-foreground">{money(p.revenueCents, lang)}</strong></span>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
