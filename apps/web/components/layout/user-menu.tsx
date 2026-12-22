"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutDashboard, LogOut, Package, Shield, Store, User as UserIcon } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { initials } from "@/lib/utils";

export function UserMenu() {
  const { user, logout } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!user) return null;
  const item = "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm hover:bg-surface-raised";
  const isSeller = user.role === "SELLER" || (user.role === "ADMIN" && user.seller?.status === "APPROVED");
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-white ring-offset-2 hover:ring-2 hover:ring-primary/30"
        aria-label={`${t("nav.account")}: ${user.name}`}
      >
        {initials(user.name)}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-60 rounded-lg border border-border bg-surface p-1.5 shadow-lg" onClick={() => setOpen(false)}>
          <div className="border-b border-border px-3 pt-1.5 pb-2.5">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          <div className="py-1">
            <Link role="menuitem" href="/profile" className={item}><UserIcon className="h-4 w-4" aria-hidden />{t("nav.profile")}</Link>
            <Link role="menuitem" href="/orders" className={item}><Package className="h-4 w-4" aria-hidden />{t("nav.orders")}</Link>
            {isSeller ? (
              <Link role="menuitem" href="/seller" className={item}><LayoutDashboard className="h-4 w-4" aria-hidden />{t("nav.sellerDashboard")}</Link>
            ) : (
              <Link role="menuitem" href="/sell" className={item}><Store className="h-4 w-4" aria-hidden />{t("nav.sell")}</Link>
            )}
            {user.role === "ADMIN" && (
              <Link role="menuitem" href="/admin" className={item}><Shield className="h-4 w-4" aria-hidden />{t("nav.admin")}</Link>
            )}
          </div>
          <div className="border-t border-border pt-1">
            <button
              role="menuitem"
              type="button"
              className={`${item} w-full text-destructive`}
              onClick={async () => {
                await logout();
                router.push("/");
              }}
            >
              <LogOut className="h-4 w-4" aria-hidden />
              {t("nav.signOut")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
