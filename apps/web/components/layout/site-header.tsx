"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Heart, Search, ShoppingCart, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCart, usePublicSettings } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Logo } from "../logo";
import { SearchBox } from "../search-box";
import { buttonClasses } from "../ui/button";
import { LanguageToggle } from "./language-toggle";
import { UserMenu } from "./user-menu";

export function CartBadge({ className }: { className?: string }) {
  const { cart } = useCart();
  const count = cart?.itemCount ?? 0;
  if (!count) return null;
  return (
    <span className={cn("absolute -top-1 -right-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white", className)}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function SiteHeader() {
  const { t, lang } = useI18n();
  const { user, loading } = useAuth();
  const { cart } = useCart();
  const settings = usePublicSettings();
  const pathname = usePathname();
  const params = useSearchParams();
  const [mobileSearch, setMobileSearch] = useState(false);
  const announcement = lang === "AM" ? (settings.data?.announcementAm ?? settings.data?.announcementEn) : settings.data?.announcementEn;

  const nav = [
    { href: "/", label: t("nav.home") },
    { href: "/products", label: t("nav.products") },
    { href: "/orders", label: t("nav.orders") },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/80">
      {announcement && <div className="bg-secondary px-4 py-1.5 text-center text-xs font-medium text-white">{announcement}</div>}
      <div className="container-page flex h-16 items-center gap-3 lg:gap-6">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {nav.map((n) => {
            const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn("rounded-md px-3 py-2 text-sm font-medium transition-colors", active ? "bg-primary-light text-primary" : "text-muted hover:text-foreground")}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden flex-1 md:block">
          <SearchBox initialQuery={pathname === "/products" ? (params.get("q") ?? "") : ""} className="max-w-xl" />
        </div>
        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <button type="button" className="rounded-md p-2 text-muted hover:bg-surface-raised md:hidden" aria-label={t("search.label")} onClick={() => setMobileSearch(true)}>
            <Search className="h-5 w-5" aria-hidden />
          </button>
          <LanguageToggle className="hidden sm:inline-flex" />
          <Link href="/wishlist" className="hidden rounded-md p-2 text-muted hover:bg-surface-raised hover:text-foreground sm:block" aria-label={t("nav.wishlist")}>
            <Heart className="h-5 w-5" aria-hidden />
          </Link>
          <Link href="/cart" className="relative rounded-md p-2 text-muted hover:bg-surface-raised hover:text-foreground" aria-label={`${t("nav.cart")} (${cart?.itemCount ?? 0})`}>
            <ShoppingCart className="h-5 w-5" aria-hidden />
            <CartBadge />
          </Link>
          {loading ? (
            <span className="h-9 w-9 rounded-full skeleton" aria-hidden />
          ) : user ? (
            <UserMenu />
          ) : (
            <>
              <Link href={`/login?next=${encodeURIComponent(pathname)}`} className={buttonClasses("ghost", "sm", "hidden sm:inline-flex")}>
                {t("nav.signIn")}
              </Link>
              <Link href="/register" className={buttonClasses("primary", "sm")}>
                {t("nav.signUp")}
              </Link>
            </>
          )}
        </div>
      </div>
      {mobileSearch && (
        <div className="absolute inset-x-0 top-0 z-50 flex h-16 items-center gap-2 border-b border-border bg-surface px-4 md:hidden">
          <SearchBox autoFocus onNavigate={() => setMobileSearch(false)} className="flex-1" />
          <button type="button" className="rounded-md p-2 text-muted" aria-label={t("common.close")} onClick={() => setMobileSearch(false)}>
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
      )}
    </header>
  );
}
