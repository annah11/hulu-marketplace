"use client";

import Link from "next/link";
import { Heart } from "lucide-react";
import { RequireAuth } from "@/components/require-auth";
import { ProductGrid } from "@/components/product/product-card";
import { useWishlist } from "@/components/product/wishlist-button";
import { buttonClasses } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { useI18n } from "@/lib/i18n";

function WishlistView() {
  const { t } = useI18n();
  const wishlist = useWishlist();
  return (
    <div className="container-page py-8">
      <PageHeader title={t("wishlist.title")} />
      {wishlist.isLoading ? (
        <ProductGridSkeleton count={4} />
      ) : wishlist.isError ? (
        <ErrorState error={wishlist.error} onRetry={() => wishlist.refetch()} />
      ) : !wishlist.data?.length ? (
        <EmptyState icon={<Heart className="h-7 w-7" aria-hidden />} title={t("wishlist.empty")} description={t("wishlist.emptyHint")} action={<Link href="/products" className={buttonClasses("primary")}>{t("home.shopNow")}</Link>} />
      ) : (
        <ProductGrid products={wishlist.data.map((w) => w.product)} />
      )}
    </div>
  );
}

export default function WishlistPage() {
  return (
    <RequireAuth>
      <WishlistView />
    </RequireAuth>
  );
}
