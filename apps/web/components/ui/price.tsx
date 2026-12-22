"use client";

import { useI18n } from "@/lib/i18n";
import { cn, discountPercent, money } from "@/lib/utils";

export function PriceTag({ cents, compareAt, size = "md", className }: { cents: number; compareAt?: number | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const { lang } = useI18n();
  const off = discountPercent(cents, compareAt);
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-2", className)}>
      <span className={cn("font-bold text-foreground", size === "lg" ? "text-2xl" : size === "md" ? "text-base" : "text-sm")}>{money(cents, lang)}</span>
      {off > 0 && compareAt && (
        <>
          <s className="text-xs text-subtle">{money(compareAt, lang)}</s>
          <span className="text-xs font-semibold text-success">−{off}%</span>
        </>
      )}
    </span>
  );
}
