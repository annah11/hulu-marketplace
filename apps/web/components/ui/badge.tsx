import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "destructive" | "info";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-surface-raised text-muted border-border",
  primary: "bg-primary-light text-primary border-primary/20",
  success: "bg-success-light text-success border-success/20",
  warning: "bg-warning-light text-warning border-warning/20",
  destructive: "bg-destructive-light text-destructive border-destructive/20",
  info: "bg-info-light text-info border-info/20",
};

export function Badge({ tone = "neutral", className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", tones[tone], className)}
      {...props}
    />
  );
}
