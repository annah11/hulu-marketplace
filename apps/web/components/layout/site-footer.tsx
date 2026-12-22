"use client";

import Link from "next/link";
import { BRAND } from "@mnalesh/validators";
import { useAuth } from "@/lib/auth";
import { usePublicSettings } from "@/lib/cart";
import { useI18n } from "@/lib/i18n";
import { Logo } from "../logo";
import { LanguageToggle } from "./language-toggle";

export function SiteFooter() {
  const { t } = useI18n();
  const { user } = useAuth();
  const settings = usePublicSettings();
  const support = settings.data?.supportEmail;
  const columns = [
    {
      title: t("footer.shop"),
      links: [
        { href: "/products", label: t("footer.allProducts") },
        { href: "/products?sort=newest", label: t("home.newArrivals") },
        { href: "/wishlist", label: t("nav.wishlist") },
        { href: "/orders", label: t("nav.orders") },
      ],
    },
    {
      title: t("footer.support"),
      links: [
        { href: "/help", label: t("footer.help") },
        { href: "/terms", label: t("footer.terms") },
        { href: "/privacy", label: t("footer.privacy") },
        ...(support ? [{ href: `mailto:${support}`, label: t("footer.contact") }] : [{ href: "/help#contact", label: t("footer.contact") }]),
      ],
    },
    {
      title: t("footer.sell"),
      links: [
        { href: "/sell", label: t("footer.openShop") },
        ...(user?.role === "SELLER" ? [{ href: "/seller", label: t("footer.sellerDashboard") }] : []),
        { href: "/help#selling", label: t("footer.help") },
      ],
    },
  ];
  return (
    <footer className="mt-16 border-t border-border bg-surface pb-20 md:pb-0">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm text-muted">{t("brand.tagline")}</p>
          <LanguageToggle />
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <h2 className="text-sm font-semibold">{col.title}</h2>
            <ul className="mt-3 space-y-2">
              {col.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-muted hover:text-primary">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-muted sm:flex-row sm:justify-between">
          <p>
            © {new Date().getFullYear()} {BRAND.name} · <span lang="am">{BRAND.nameAm}</span>. {t("footer.rights")}
          </p>
          <p>{t("footer.payments")}</p>
        </div>
      </div>
    </footer>
  );
}
