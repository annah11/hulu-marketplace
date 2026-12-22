"use client";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Two-option segmented control: English / አማርኛ. */
export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t("nav.language")} className={cn("inline-flex rounded-md border border-border bg-surface-raised p-0.5 text-xs font-semibold", className)}>
      {(["EN", "AM"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
          lang={l === "AM" ? "am" : "en"}
          className={cn("rounded-[7px] px-2 py-1 transition-colors", lang === l ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}
        >
          {l === "EN" ? "EN" : "አማ"}
          <span className="sr-only">{l === "EN" ? " English" : " አማርኛ"}</span>
        </button>
      ))}
    </div>
  );
}
