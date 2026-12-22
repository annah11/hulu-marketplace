"use client";

import { useI18n, type MessageKey } from "@/lib/i18n";
import { Badge, type BadgeTone } from "./badge";

const TONES: Record<string, BadgeTone> = {
  PENDING_PAYMENT: "warning",
  PENDING: "warning",
  PAID: "info",
  PROCESSING: "info",
  SHIPPED: "primary",
  DELIVERED: "success",
  SUCCESS: "success",
  APPROVED: "success",
  ACTIVE: "success",
  CANCELLED: "neutral",
  ARCHIVED: "neutral",
  DRAFT: "neutral",
  REFUNDED: "neutral",
  FAILED: "destructive",
  REJECTED: "destructive",
  SUSPENDED: "destructive",
};

/** Coloured, translated label for any order / payment / seller / product status. */
export function StatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  const key = `status.${status}` as MessageKey;
  const label = t(key);
  return <Badge tone={TONES[status] ?? "neutral"}>{label === key ? status.replace(/_/g, " ").toLowerCase() : label}</Badge>;
}
