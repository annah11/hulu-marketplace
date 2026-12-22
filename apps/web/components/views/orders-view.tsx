"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronRight, Package } from "lucide-react";
import { request } from "@/lib/api";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { Order } from "@/lib/types";
import { cn, formatDate, money } from "@/lib/utils";
import { ProductImage } from "../product/product-image";
import { buttonClasses } from "../ui/button";
import { Card, PageHeader } from "../ui/card";
import { Pagination } from "../ui/pagination";
import { Skeleton } from "../ui/skeleton";
import { EmptyState, ErrorState } from "../ui/states";
import { StatusBadge } from "../ui/status-badge";

const FILTERS = ["", "PENDING_PAYMENT", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"] as const;

export function OrdersView() {
  const { t, lang } = useI18n();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ["orders", { status, page }],
    queryFn: () => request<Order[]>("/orders", { query: { status, page, pageSize: 10 } }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="container-page py-8">
      <PageHeader title={t("orders.title")} />
      <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter orders">
        {FILTERS.map((f) => (
          <button
            key={f || "all"}
            role="tab"
            aria-selected={status === f}
            onClick={() => { setStatus(f); setPage(1); }}
            className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium", status === f ? "border-primary bg-primary text-white" : "border-border bg-surface text-muted hover:text-foreground")}
          >
            {f ? t(`status.${f}` as MessageKey) : t("orders.all")}
          </button>
        ))}
      </div>
      {orders.isLoading ? (
        <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
      ) : !orders.data?.data.length ? (
        <EmptyState icon={<Package className="h-7 w-7" aria-hidden />} title={t("orders.empty")} description={t("orders.emptyHint")} action={<Link href="/products" className={buttonClasses("primary")}>{t("home.shopNow")}</Link>} />
      ) : (
        <>
          <ul className="space-y-3">
            {orders.data.data.map((o) => (
              <li key={o.id}>
                <Link href={`/orders/${o.id}`} className="block">
                  <Card className="flex flex-col gap-4 p-4 transition hover:border-primary/40 hover:shadow-md sm:flex-row sm:items-center">
                    <div className="flex -space-x-3">
                      {o.items.slice(0, 3).map((i) => (
                        <ProductImage key={i.id} src={i.imageUrl} alt="" className="h-14 w-14 rounded-md border-2 border-surface" />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{t("orders.order")} #{o.orderNumber}</span>
                        <StatusBadge status={o.status} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {t("orders.placed")} {formatDate(o.createdAt, lang)} · {o.items.reduce((n, i) => n + i.quantity, 0)} {t("orders.items")}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="text-lg font-bold">{money(o.totalCents, lang)}</span>
                      <ChevronRight className="h-5 w-5 text-subtle" aria-hidden />
                    </div>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination meta={orders.data.meta} onPage={setPage} />
        </>
      )}
    </div>
  );
}
