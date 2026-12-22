"use client";

import { useEffect, useState, type FormEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SearchX, SlidersHorizontal, X } from "lucide-react";
import { api, request } from "@/lib/api";
import { useI18n, type MessageKey } from "@/lib/i18n";
import type { Category, ProductCard } from "@/lib/types";
import { cn, localized } from "@/lib/utils";
import { ProductGrid } from "../product/product-card";
import { Button } from "../ui/button";
import { Checkbox, Input, Select } from "../ui/input";
import { Pagination } from "../ui/pagination";
import { ProductGridSkeleton } from "../ui/skeleton";
import { EmptyState, ErrorState } from "../ui/states";

const SORTS = ["relevance", "newest", "price_asc", "price_desc", "rating", "popular"] as const;

export function ProductsView() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const sortParam = params.get("sort");
  const sort = SORTS.includes(sortParam as (typeof SORTS)[number]) ? sortParam! : q ? "relevance" : "newest";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const minPrice = params.get("minPrice") ?? "";
  const maxPrice = params.get("maxPrice") ?? "";
  const inStock = params.get("inStock") === "true";

  const [priceDraft, setPriceDraft] = useState({ min: minPrice, max: maxPrice });
  useEffect(() => setPriceDraft({ min: minPrice, max: maxPrice }), [minPrice, maxPrice]);

  const update = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    if (resetPage) next.delete("page");
    router.push(`${pathname}?${next.toString()}`, { scroll: !resetPage });
  };

  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/categories", { auth: false }), staleTime: 5 * 60_000 });
  const results = useQuery({
    queryKey: ["products", { q, category, sort, page, minPrice, maxPrice, inStock }],
    queryFn: ({ signal }) =>
      request<ProductCard[]>("/products", {
        auth: false,
        signal,
        query: { q, category, sort: sort === "relevance" && !q ? undefined : sort, page, pageSize: 24, minPrice, maxPrice, inStock: inStock ? "true" : undefined },
      }),
    placeholderData: keepPreviousData,
  });

  const activeCategory = categories.data?.find((c) => c.slug === category);
  const heading = q
    ? `${t("search.resultsFor")} “${q}”`
    : activeCategory
      ? localized(activeCategory.nameEn, activeCategory.nameAm, lang)
      : t("footer.allProducts");
  const hasFilters = !!(category || minPrice || maxPrice || inStock);

  const applyPrice = (e: FormEvent) => {
    e.preventDefault();
    update({ minPrice: priceDraft.min, maxPrice: priceDraft.max });
    setFiltersOpen(false);
  };

  const filters = (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("filters.category")}</legend>
        <ul className="space-y-0.5">
          <li>
            <button type="button" onClick={() => update({ category: null })} className={cn("w-full rounded-md px-2.5 py-1.5 text-left text-sm", !category ? "bg-primary-light font-semibold text-primary" : "text-muted hover:bg-surface-raised")}>
              {t("filters.allCategories")}
            </button>
          </li>
          {(categories.data ?? []).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={category === c.slug}
                onClick={() => {
                  update({ category: c.slug });
                  setFiltersOpen(false);
                }}
                className={cn("flex w-full justify-between rounded-md px-2.5 py-1.5 text-left text-sm", c.parentId && "pl-6", category === c.slug ? "bg-primary-light font-semibold text-primary" : "text-muted hover:bg-surface-raised")}
              >
                <span>{localized(c.nameEn, c.nameAm, lang)}</span>
                <span className="text-xs text-subtle">{c.productCount}</span>
              </button>
            </li>
          ))}
        </ul>
      </fieldset>
      <form onSubmit={applyPrice}>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t("filters.price")}</legend>
          <div className="flex items-center gap-2">
            <Input type="number" min={0} inputMode="decimal" aria-label={t("filters.min")} placeholder={t("filters.min")} value={priceDraft.min} onChange={(e) => setPriceDraft((d) => ({ ...d, min: e.target.value }))} />
            <span className="text-subtle">–</span>
            <Input type="number" min={0} inputMode="decimal" aria-label={t("filters.max")} placeholder={t("filters.max")} value={priceDraft.max} onChange={(e) => setPriceDraft((d) => ({ ...d, max: e.target.value }))} />
          </div>
          <Button type="submit" variant="outline" size="sm" className="mt-2 w-full">
            {t("filters.apply")}
          </Button>
        </fieldset>
      </form>
      <Checkbox label={t("filters.inStock")} checked={inStock} onChange={(e) => update({ inStock: e.target.checked ? "true" : null })} />
      {hasFilters && (
        <Button variant="ghost" size="sm" onClick={() => update({ category: null, minPrice: null, maxPrice: null, inStock: null })}>
          <X className="h-4 w-4" aria-hidden /> {t("filters.clear")}
        </Button>
      )}
    </div>
  );

  return (
    <div className="container-page py-6 sm:py-8">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{heading}</h1>
          {results.data?.meta && (
            <p className="mt-1 text-sm text-muted" aria-live="polite">
              {results.data.meta.total} {t("search.results")}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setFiltersOpen(true)} aria-expanded={filtersOpen}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> {t("filters.title")}
          </Button>
          <label className="flex items-center gap-2 text-sm text-muted">
            <span className="hidden sm:inline">{t("sort.label")}</span>
            <Select value={sort} onChange={(e) => update({ sort: e.target.value })} className="h-9 w-auto" aria-label={t("sort.label")}>
              {SORTS.filter((s) => s !== "relevance" || q).map((s) => (
                <option key={s} value={s}>
                  {t(`sort.${s}` as MessageKey)}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="hidden lg:block" aria-label={t("filters.title")}>
          {filters}
        </aside>
        {filtersOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={t("filters.title")}>
            <div className="absolute inset-0 bg-black/40" onClick={() => setFiltersOpen(false)} />
            <div className="absolute inset-y-0 right-0 w-[85%] max-w-sm overflow-y-auto bg-surface p-5 shadow-lg">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">{t("filters.title")}</h2>
                <button type="button" onClick={() => setFiltersOpen(false)} aria-label={t("common.close")} className="rounded-md p-1 hover:bg-surface-raised">
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>
              {filters}
            </div>
          </div>
        )}
        <section aria-label={t("search.products")} aria-busy={results.isFetching}>
          {results.isLoading ? (
            <ProductGridSkeleton />
          ) : results.isError ? (
            <ErrorState error={results.error} onRetry={() => results.refetch()} />
          ) : results.data && results.data.data.length > 0 ? (
            <div className={cn("transition-opacity", results.isFetching && "opacity-60")}>
              <ProductGrid products={results.data.data} />
              <Pagination meta={results.data.meta} onPage={(p) => update({ page: String(p) }, false)} />
            </div>
          ) : (
            <EmptyState
              icon={<SearchX className="h-7 w-7" aria-hidden />}
              title={t("search.noResults")}
              description={t("search.noResultsHint")}
              action={hasFilters ? <Button variant="outline" onClick={() => update({ category: null, minPrice: null, maxPrice: null, inStock: null })}>{t("filters.clear")}</Button> : undefined}
            />
          )}
        </section>
      </div>
    </div>
  );
}
