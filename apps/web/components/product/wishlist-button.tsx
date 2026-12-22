"use client";

import { Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { WishlistEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

export function useWishlist() {
  const { user } = useAuth();
  return useQuery({ queryKey: ["wishlist"], queryFn: () => api<WishlistEntry[]>("/wishlist"), enabled: !!user });
}

export function WishlistButton({ productId, className, withLabel }: { productId: string; className?: string; withLabel?: boolean }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const wishlist = useWishlist();
  const saved = !!wishlist.data?.some((w) => w.product.id === productId);

  const toggle = useMutation({
    mutationFn: () => (saved ? api(`/wishlist/${productId}`, { method: "DELETE" }) : api("/wishlist", { body: { productId } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["wishlist"] }),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const label = saved ? t("product.removeWishlist") : t("product.saveWishlist");
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={label}
      title={label}
      disabled={toggle.isPending}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!user) return router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        toggle.mutate();
      }}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full bg-surface/90 text-foreground shadow-sm transition hover:scale-105 hover:text-primary disabled:opacity-60",
        withLabel ? "h-10 rounded-md border border-border-strong px-4 text-sm font-semibold hover:scale-100" : "h-9 w-9",
        className,
      )}
    >
      <Heart className={cn("h-4 w-4", saved && "fill-primary text-primary")} aria-hidden />
      {withLabel && <span>{label}</span>}
    </button>
  );
}
