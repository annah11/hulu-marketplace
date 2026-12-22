"use client";

import type { ReactNode } from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "./button";

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface px-6 py-14 text-center", className)}>
      <div className="mb-4 rounded-full bg-primary-light p-4 text-primary">{icon ?? <Inbox className="h-7 w-7" aria-hidden />}</div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {description && <p className="mt-1 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const { t } = useI18n();
  return (
    <div role="alert" className={cn("flex flex-col items-center rounded-lg border border-destructive/20 bg-destructive-light px-6 py-10 text-center", className)}>
      <AlertTriangle className="mb-3 h-8 w-8 text-destructive" aria-hidden />
      <h2 className="font-semibold">{t("common.error")}</h2>
      <p className="mt-1 max-w-md text-sm text-muted">{errorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" className="mt-4" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center py-16">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-primary-light border-t-primary" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  );
}
