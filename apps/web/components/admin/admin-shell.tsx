"use client";

import type { ReactNode } from "react";
import { CreditCard, FolderTree, History, LayoutDashboard, Package, Search, Settings, ShoppingBag, Store, Users } from "lucide-react";
import { ConsoleShell } from "../layout/console-shell";
import { RequireAuth } from "../require-auth";

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/sellers", label: "Sellers", icon: Store },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/categories", label: "Categories", icon: FolderTree },
  { href: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { href: "/admin/payments", label: "Payments", icon: CreditCard },
  { href: "/admin/search", label: "Search vocabulary", icon: Search },
  { href: "/admin/settings", label: "Settings", icon: Settings },
  { href: "/admin/audit", label: "Audit log", icon: History },
];

/** Admin console. The admin API (requireRole ADMIN) is the real gate; this only shapes the UI. */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <RequireAuth roles={["ADMIN"]}>
      <ConsoleShell nav={NAV} badge="Admin">{children}</ConsoleShell>
    </RequireAuth>
  );
}
