import { Suspense } from "react";
import type { Metadata } from "next";
import { ProductGridSkeleton } from "@/components/ui/skeleton";
import { ProductsView } from "@/components/views/products-view";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const { q, category } = await searchParams;
  if (typeof q === "string" && q) return { title: `“${q}”`, robots: { index: false } };
  if (typeof category === "string" && category) return { title: category.replace(/-/g, " ") };
  return { title: "All products", description: "Browse products from approved Ethiopian sellers on Mnalesh." };
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<div className="container-page py-8"><ProductGridSkeleton /></div>}>
      <ProductsView />
    </Suspense>
  );
}
