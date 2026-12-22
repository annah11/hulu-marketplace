import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function RatingStars({ value, count, size = "sm", className }: { value: number; count?: number; size?: "sm" | "md"; className?: string }) {
  const px = size === "sm" ? "h-3.5 w-3.5" : "h-5 w-5";
  return (
    <span className={cn("inline-flex items-center gap-1", className)} aria-label={`Rated ${value.toFixed(1)} out of 5${count !== undefined ? ` from ${count} reviews` : ""}`}>
      <span className="inline-flex" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star key={i} className={cn(px, i <= Math.round(value) ? "fill-accent text-accent" : "fill-border text-border")} />
        ))}
      </span>
      {count !== undefined && <span className="text-xs text-muted">({count})</span>}
    </span>
  );
}

/** Accessible 1–5 rating input (radio group). */
export function RatingInput({ value, onChange, name = "rating" }: { value: number; onChange: (v: number) => void; name?: string }) {
  return (
    <div role="radiogroup" aria-label="Rating" className="flex gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <label key={i} className="cursor-pointer">
          <input type="radio" name={name} value={i} checked={value === i} onChange={() => onChange(i)} className="sr-only" />
          <Star aria-hidden className={cn("h-7 w-7 transition-colors", i <= value ? "fill-accent text-accent" : "fill-border text-border-strong")} />
          <span className="sr-only">{i} star{i > 1 ? "s" : ""}</span>
        </label>
      ))}
    </div>
  );
}
