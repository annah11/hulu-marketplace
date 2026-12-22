"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Clock, Loader2, Search, Tag, X } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { Suggestions } from "@/lib/types";
import { searchHistory, useDebouncedValue } from "@/lib/use-debounce";
import { cn, localized, money } from "@/lib/utils";

type Option =
  | { kind: "history"; label: string; value: string }
  | { kind: "category"; label: string; value: string }
  | { kind: "product"; label: string; value: string; price: number; imageUrl: string | null }
  | { kind: "query"; label: string; value: string };

/**
 * Search input with debounced suggestions (products + categories), recent-search history and full
 * keyboard support, following the WAI-ARIA combobox pattern.
 */
export function SearchBox({ initialQuery = "", className, autoFocus, onNavigate }: { initialQuery?: string; className?: string; autoFocus?: boolean; onNavigate?: () => void }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [history, setHistory] = useState<string[]>([]);
  const debounced = useDebouncedValue(value.trim(), 250);

  useEffect(() => setValue(initialQuery), [initialQuery]);

  // ⌘K / Ctrl+K focuses search from anywhere.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const suggestions = useQuery({
    queryKey: ["suggest", debounced],
    queryFn: ({ signal }) => api<Suggestions>("/search/suggest", { query: { q: debounced, limit: 6 }, auth: false, signal }),
    enabled: open && debounced.length >= 2,
    staleTime: 60_000,
  });

  const options = useMemo<Option[]>(() => {
    if (debounced.length < 2) return history.map((h) => ({ kind: "history", label: h, value: h }));
    const data = suggestions.data;
    return [
      { kind: "query", label: debounced, value: debounced },
      ...(data?.categories ?? []).map((c) => ({ kind: "category" as const, label: localized(c.nameEn, c.nameAm, lang), value: c.slug })),
      ...(data?.products ?? []).map((p) => ({ kind: "product" as const, label: localized(p.name, p.nameAm, lang), value: p.slug, price: p.priceCents, imageUrl: p.imageUrl })),
    ];
  }, [debounced, history, suggestions.data, lang]);

  const go = (opt: Option | { kind: "query"; value: string }) => {
    setOpen(false);
    setActive(-1);
    inputRef.current?.blur();
    onNavigate?.();
    if (opt.kind === "product") return router.push(`/products/${opt.value}`);
    if (opt.kind === "category") return router.push(`/products?category=${encodeURIComponent(opt.value)}`);
    searchHistory.add(opt.value);
    router.push(`/products?q=${encodeURIComponent(opt.value)}`);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = value.trim();
    if (active >= 0 && options[active]) return go(options[active]);
    if (q) go({ kind: "query", value: q });
    else router.push("/products");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  };

  const showPanel = open && (options.length > 0 || (debounced.length >= 2 && !suggestions.isFetching));

  return (
    <form role="search" onSubmit={submit} className={cn("relative w-full", className)}>
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t("search.label")}
      </label>
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-subtle" aria-hidden />
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        enterKeyHint="search"
        maxLength={100}
        value={value}
        placeholder={t("search.placeholder")}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => {
          setHistory(searchHistory.read());
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        className="h-10 w-full rounded-md border border-border bg-surface-raised pr-16 pl-9 text-sm placeholder:text-subtle focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
        {suggestions.isFetching && <Loader2 className="h-4 w-4 animate-spin text-subtle" aria-label={t("common.loading")} />}
        {value ? (
          <button type="button" onClick={() => { setValue(""); inputRef.current?.focus(); }} className="rounded p-1 text-subtle hover:text-foreground" aria-label={t("search.clearHistory")}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : (
          <kbd className="hidden rounded border border-border bg-surface px-1.5 text-[10px] font-semibold text-subtle md:inline">⌘K</kbd>
        )}
      </div>

      {showPanel && (
        <div className="absolute top-full right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-lg border border-border bg-surface shadow-lg">
          {debounced.length < 2 && history.length > 0 && (
            <div className="flex items-center justify-between px-3 pt-2.5 pb-1 text-xs font-semibold text-muted">
              <span>{t("search.recent")}</span>
              <button
                type="button"
                className="text-primary hover:underline"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  searchHistory.clear();
                  setHistory([]);
                }}
              >
                {t("search.clearHistory")}
              </button>
            </div>
          )}
          <ul id={listId} role="listbox" aria-label={t("search.label")} className="max-h-[60vh] overflow-y-auto py-1">
            {options.map((opt, i) => (
              <li
                key={`${opt.kind}-${opt.value}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(opt)}
                onMouseEnter={() => setActive(i)}
                className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 text-sm", i === active && "bg-surface-raised")}
              >
                {opt.kind === "history" && <Clock className="h-4 w-4 text-subtle" aria-hidden />}
                {opt.kind === "query" && <Search className="h-4 w-4 text-subtle" aria-hidden />}
                {opt.kind === "category" && <Tag className="h-4 w-4 text-primary" aria-hidden />}
                {opt.kind === "product" &&
                  (opt.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- tiny thumbnail from arbitrary storage hosts
                    <img src={opt.imageUrl} alt="" className="h-8 w-8 rounded-sm object-cover" />
                  ) : (
                    <span className="h-8 w-8 rounded-sm bg-surface-raised" />
                  ))}
                <span className="flex-1 truncate">
                  {opt.kind === "query" ? (
                    <>
                      {t("search.searchFor")} <strong>“{opt.label}”</strong>
                    </>
                  ) : (
                    opt.label
                  )}
                </span>
                {opt.kind === "category" && <span className="text-xs text-muted">{t("search.categories")}</span>}
                {opt.kind === "product" && <span className="text-xs font-semibold">{money(opt.price, lang)}</span>}
              </li>
            ))}
          </ul>
          {debounced.length >= 2 && !suggestions.isFetching && suggestions.data && suggestions.data.products.length === 0 && suggestions.data.categories.length === 0 && (
            <p className="border-t border-border px-3 py-2.5 text-xs text-muted">{t("search.noSuggestions")}</p>
          )}
        </div>
      )}
    </form>
  );
}
