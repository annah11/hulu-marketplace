"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MapPin, Package, Store } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { Shop } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { ProductGrid } from "../product/product-card";
import { Pagination } from "../ui/pagination";
import { RatingStars } from "../ui/rating";
import { ProductGridSkeleton } from "../ui/skeleton";
import { EmptyState } from "../ui/states";

export function ShopView({ initial }: { initial: Shop }) {
  const { t, lang } = useI18n();
  const [page, setPage] = useState(1);
  const shop = useQuery({
    queryKey: ["shop", initial.slug, page],
    queryFn: () => api<Shop>(`/sellers/${initial.slug}`, { query: { page, pageSize: 24 }, auth: false }),
    initialData: page === 1 ? initial : undefined,
    placeholderData: keepPreviousData,
  });
  const data = shop.data ?? initial;
  return (
    <div className="container-page py-6 sm:py-8">
      <section className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-6 shadow-sm sm:flex-row sm:items-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary-light text-primary">
          <Store className="h-8 w-8" aria-hidden />
        </span>
        <div className="flex-1">
          <h1 className="text-2xl font-bold">{data.shopName}</h1>
          {data.description && <p className="mt-1 max-w-2xl text-sm text-muted">{data.description}</p>}
          <ul className="mt-3 flex flex-wrap gap-4 text-sm text-muted">
            <li className="flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{data.city}</li>
            <li className="flex items-center gap-1"><Package className="h-4 w-4" aria-hidden />{data.productCount} {t("nav.products").toLowerCase()}</li>
            {data.ratingCount > 0 && <li><RatingStars value={data.ratingAverage} count={data.ratingCount} /></li>}
            <li>{t("profile.memberSince")} {formatDate(data.approvedAt ?? data.createdAt, lang)}</li>
          </ul>
        </div>
      </section>
      <div className="mt-8">
        {shop.isFetching && !shop.data ? (
          <ProductGridSkeleton />
        ) : data.products.length === 0 ? (
          <EmptyState title={t("search.noResults")} />
        ) : (
          <>
            <ProductGrid products={data.products} />
            <Pagination meta={data.productsMeta} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
