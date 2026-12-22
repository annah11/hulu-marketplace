"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "../logo";
import { LanguageToggle } from "./language-toggle";
import { SkipLink } from "./skip-link";
import { UserMenu } from "./user-menu";

export interface ConsoleNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

/** Sidebar layout shared by the seller dashboard and the admin console. */
export function ConsoleShell({ nav, badge, children }: { nav: ConsoleNavItem[]; badge: string; children: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const links = (
    <ul className="space-y-0.5">
      {nav.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link href={href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors", active ? "bg-primary-light text-primary" : "text-muted hover:bg-surface-raised hover:text-foreground")}>
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </Link>
          </li>
        );
      })}
      <li className="pt-4">
        <Link href="/" className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-muted hover:bg-surface-raised">
          <ArrowLeft className="h-4 w-4" aria-hidden />
          Back to store
        </Link>
      </li>
    </ul>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
      <SkipLink />
      <aside className="hidden border-r border-border bg-surface lg:block">
        <div className="sticky top-0 flex h-dvh flex-col p-4">
          <Logo suffix={badge} className="mb-6 px-2" />
          <nav aria-label={`${badge} navigation`} className="flex-1 overflow-y-auto">{links}</nav>
        </div>
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 bg-surface p-4 shadow-lg">
            <div className="mb-6 flex items-center justify-between">
              <Logo suffix={badge} />
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded-md p-1 hover:bg-surface-raised"><X className="h-5 w-5" aria-hidden /></button>
            </div>
            <nav aria-label={`${badge} navigation`}>{links}</nav>
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur sm:px-6">
          <button type="button" className="rounded-md p-1.5 hover:bg-surface-raised lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
            <Menu className="h-5 w-5" aria-hidden />
          </button>
          <span className="lg:hidden"><Logo suffix={badge} /></span>
          <div className="ml-auto flex items-center gap-3">
            <LanguageToggle />
            <UserMenu />
          </div>
        </header>
        <main id="main" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
