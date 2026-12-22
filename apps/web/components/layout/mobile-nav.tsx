"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart, Home, LayoutGrid, ShoppingCart, User } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { CartBadge } from "./site-header";

export function MobileNav() {
  const { t } = useI18n();
  const pathname = usePathname();
  const items = [
    { href: "/", label: t("nav.home"), icon: Home },
    { href: "/products", label: t("nav.browse"), icon: LayoutGrid },
    { href: "/wishlist", label: t("nav.wishlist"), icon: Heart },
    { href: "/cart", label: t("nav.cart"), icon: ShoppingCart, badge: true },
    { href: "/profile", label: t("nav.account"), icon: User },
  ];
  return (
    <nav aria-label="Mobile" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {items.map(({ href, label, icon: Icon, badge }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium", active ? "text-primary" : "text-muted")}>
                <span className="relative">
                  <Icon className="h-5 w-5" aria-hidden />
                  {badge && <CartBadge className="-top-1.5 -right-2.5" />}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
