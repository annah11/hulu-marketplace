"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BadgeCheck, Languages, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { Category, ProductCard } from "@/lib/types";
import { localized } from "@/lib/utils";
import { ProductGrid } from "../product/product-card";
import { SearchBox } from "../search-box";
import { buttonClasses } from "../ui/button";
import { ProductGridSkeleton, Skeleton } from "../ui/skeleton";
import { EmptyState, ErrorState } from "../ui/states";

/** Uses server-fetched data when available, otherwise fetches on the client (e.g. API was down at render). */
function useFallback<T>(key: unknown[], path: string, query: Record<string, string | number>, initial: T | null) {
  return useQuery({
    queryKey: key,
    queryFn: () => api<T>(path, { query, auth: false }),
    initialData: initial ?? undefined,
    staleTime: 60_000,
  });
}

export function HomeView({ categories, popular, newest }: { categories: Category[] | null; popular: ProductCard[] | null; newest: ProductCard[] | null }) {
  const { t, lang } = useI18n();
  const cats = useFallback<Category[]>(["categories"], "/categories", {}, categories);
  const pop = useFallback<ProductCard[]>(["products", "home-popular"], "/products", { sort: "popular", pageSize: 8 }, popular);
  const fresh = useFallback<ProductCard[]>(["products", "home-newest"], "/products", { sort: "newest", pageSize: 8 }, newest);
  const topLevel = (cats.data ?? []).filter((c) => !c.parentId);

  return (
    <>
      <section className="relative overflow-hidden border-b border-border bg-gradient-to-br from-primary-light via-background to-background">
        <div className="container-page grid items-center gap-10 py-12 md:py-20 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-surface px-3 py-1 text-xs font-semibold text-primary">
              <span lang="am">ምናለሽ</span> · Mnalesh
            </p>
            <h1 className="text-3xl leading-tight font-extrabold tracking-tight sm:text-5xl">{t("home.heroTitle")}</h1>
            <p className="mt-4 max-w-xl text-base text-muted sm:text-lg">{t("home.heroText")}</p>
            <SearchBox className="mt-6 max-w-xl" />
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/products" className={buttonClasses("primary", "lg")}>
                {t("home.shopNow")} <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <Link href="/sell" className={buttonClasses("outline", "lg")}>
                {t("home.startSelling")}
              </Link>
            </div>
          </div>
          <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
            {[
              { icon: ShieldCheck, title: t("home.trustPay"), text: t("home.trustPayText") },
              { icon: BadgeCheck, title: t("home.trustSellers"), text: t("home.trustSellersText") },
              { icon: Languages, title: t("home.trustSearch"), text: t("home.trustSearchText") },
            ].map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3 rounded-lg border border-border bg-surface p-4 shadow-sm">
                <span className="h-fit rounded-md bg-primary-light p-2 text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div>
                  <h2 className="text-sm font-semibold">{title}</h2>
                  <p className="mt-0.5 text-sm text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="container-page py-10" aria-labelledby="cats">
        <SectionTitle id="cats" title={t("home.categories")} href="/products" more={t("home.viewAll")} />
        {cats.isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-20" />)}
          </div>
        ) : cats.isError ? (
          <ErrorState error={cats.error} onRetry={() => cats.refetch()} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {topLevel.map((c) => (
              <li key={c.id}>
                <Link href={`/products?category=${c.slug}`} className="flex h-full flex-col rounded-lg border border-border bg-surface p-4 shadow-sm transition hover:border-primary/40 hover:shadow-md">
                  <span className="font-semibold">{localized(c.nameEn, c.nameAm, lang)}</span>
                  <span className="text-sm text-muted" lang={lang === "AM" ? "en" : "am"}>
                    {lang === "AM" ? c.nameEn : c.nameAm}
                  </span>
                  <span className="mt-2 text-xs text-subtle">{c.productCount} {t("nav.products").toLowerCase()}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ProductSection id="popular" title={t("home.featured")} href="/products?sort=popular" query={pop} />
      <ProductSection id="newest" title={t("home.newArrivals")} href="/products?sort=newest" query={fresh} />

      <section className="container-page py-10">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-secondary p-8 text-white sm:flex-row sm:items-center sm:p-10">
          <div>
            <h2 className="text-2xl font-bold">{t("home.sellTitle")}</h2>
            <p className="mt-2 max-w-xl text-white/75">{t("home.sellText")}</p>
          </div>
          <Link href="/sell" className={buttonClasses("primary", "lg")}>
            {t("home.startSelling")}
          </Link>
        </div>
      </section>
    </>
  );
}

function SectionTitle({ id, title, href, more }: { id: string; title: string; href: string; more: string }) {
  return (
    <div className="mb-5 flex items-end justify-between">
      <h2 id={id} className="text-xl font-bold tracking-tight sm:text-2xl">
        {title}
      </h2>
      <Link href={href} className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
        {more} <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  );
}

function ProductSection({ id, title, href, query }: { id: string; title: string; href: string; query: ReturnType<typeof useQuery<ProductCard[]>> }) {
  const { t } = useI18n();
  return (
    <section className="container-page py-8" aria-labelledby={id}>
      <SectionTitle id={id} title={title} href={href} more={t("home.viewAll")} />
      {query.isLoading ? (
        <ProductGridSkeleton count={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : query.data && query.data.length > 0 ? (
        <ProductGrid products={query.data} />
      ) : (
        <EmptyState title={t("search.noResults")} />
      )}
    </section>
  );
}
