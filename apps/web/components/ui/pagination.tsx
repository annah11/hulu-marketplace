"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { PaginationMeta } from "@/lib/types";
import { Button } from "./button";

export function Pagination({ meta, onPage }: { meta?: PaginationMeta; onPage: (page: number) => void }) {
  const { t } = useI18n();
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-center gap-3">
      <Button variant="outline" size="sm" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>
        <ChevronLeft className="h-4 w-4" aria-hidden /> {t("common.previous")}
      </Button>
      <span className="text-sm text-muted">
        {t("common.page")} {meta.page} {t("common.of")} {meta.totalPages}
      </span>
      <Button variant="outline" size="sm" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>
        {t("common.next")} <ChevronRight className="h-4 w-4" aria-hidden />
      </Button>
    </nav>
  );
}
