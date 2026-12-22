"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, LayoutDashboard, Package, Settings, ShoppingBag, Store } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { SellerProfile } from "@/lib/types";
import { ConsoleShell } from "../layout/console-shell";
import { RequireAuth } from "../require-auth";
import { buttonClasses } from "../ui/button";
import { EmptyState, Spinner } from "../ui/states";

export function useSellerProfile() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["seller", "me"], queryFn: () => api<SellerProfile | null>("/seller/me"), enabled: !!user });
}

function ApprovedOnly({ children }: { children: ReactNode }) {
  const profile = useSellerProfile();
  const { t } = useI18n();
  if (profile.isLoading) return <Spinner />;
  if (profile.data?.status !== "APPROVED") {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <EmptyState
          icon={<Store className="h-7 w-7" aria-hidden />}
          title={profile.data ? `Your shop is ${profile.data.status.toLowerCase()}` : "You don’t have a shop yet"}
          description={profile.data?.status === "PENDING" ? "An administrator will review your application soon." : "Apply to sell on Mnalesh to unlock the seller dashboard."}
          action={<Link href="/sell" className={buttonClasses("primary")}>{t("nav.sell")}</Link>}
        />
      </div>
    );
  }
  return <>{children}</>;
}

export function SellerShell({ children }: { children: ReactNode }) {
  const nav = [
    { href: "/seller", label: "Overview", icon: LayoutDashboard, exact: true },
    { href: "/seller/products", label: "Products", icon: Package },
    { href: "/seller/orders", label: "Orders", icon: ShoppingBag },
    { href: "/seller/sales", label: "Sales history", icon: BarChart3 },
    { href: "/seller/settings", label: "Shop settings", icon: Settings },
  ];
  return (
    <RequireAuth roles={["SELLER", "ADMIN"]}>
      <ApprovedOnly>
        <ConsoleShell nav={nav} badge="Seller">{children}</ConsoleShell>
      </ApprovedOnly>
    </RequireAuth>
  );
}
