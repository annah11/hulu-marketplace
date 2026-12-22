import { ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Product photo. Images come from whichever storage driver the API uses (local /uploads or
 * Supabase Storage), so a plain lazy <img> is used instead of next/image's host allow-list.
 */
export function ProductImage({ src, alt, className, eager }: { src: string | null | undefined; alt: string; className?: string; eager?: boolean }) {
  if (!src) {
    return (
      <div className={cn("flex items-center justify-center bg-surface-raised text-subtle", className)} role="img" aria-label={alt}>
        <ImageOff className="h-8 w-8" aria-hidden />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- storage host varies per deployment
    <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className={cn("object-cover", className)} />
  );
}
