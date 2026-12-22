import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverGet } from "@/lib/api";
import type { Shop } from "@/lib/types";
import { ShopView } from "@/components/views/shop-view";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const res = await serverGet<Shop>(`/sellers/${encodeURIComponent(slug)}`);
  if (!res) return { title: "Shop" };
  return { title: res.data.shopName, description: res.data.description?.slice(0, 160) ?? `${res.data.shopName} on Mnalesh` };
}

export default async function ShopPage({ params }: Props) {
  const { slug } = await params;
  const res = await serverGet<Shop>(`/sellers/${encodeURIComponent(slug)}`);
  if (!res) notFound();
  return <ShopView initial={res.data} />;
}
