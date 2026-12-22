import { serverGet } from "@/lib/api";
import type { Category, ProductCard } from "@/lib/types";
import { HomeView } from "@/components/views/home-view";

export const revalidate = 60;

export default async function HomePage() {
  const [categories, popular, newest] = await Promise.all([
    serverGet<Category[]>("/categories"),
    serverGet<ProductCard[]>("/products", { sort: "popular", pageSize: 8 }),
    serverGet<ProductCard[]>("/products", { sort: "newest", pageSize: 8 }),
  ]);
  return (
    <HomeView
      categories={categories?.data ?? null}
      popular={popular?.data ?? null}
      newest={newest?.data ?? null}
    />
  );
}
