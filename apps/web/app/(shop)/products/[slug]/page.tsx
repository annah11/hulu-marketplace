import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { centsToEtb } from "@mnalesh/validators";
import { serverGet } from "@/lib/api";
import type { ProductDetail } from "@/lib/types";
import { ProductDetailView } from "@/components/views/product-detail-view";

type Props = { params: Promise<{ slug: string }> };

const load = (slug: string) => serverGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`, undefined, 30);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const res = await load(slug);
  if (!res) return { title: "Product" };
  const p = res.data;
  const description = p.description.slice(0, 160);
  return {
    title: p.nameAm ? `${p.name} · ${p.nameAm}` : p.name,
    description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { title: p.name, description, images: p.images[0] ? [{ url: p.images[0].url, alt: p.name }] : undefined },
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const res = await load(slug);
  if (!res) notFound();
  const p = res.data;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description,
    image: p.images.map((i) => i.url),
    sku: p.sku ?? p.id,
    brand: { "@type": "Brand", name: p.seller.shopName },
    offers: {
      "@type": "Offer",
      priceCurrency: "ETB",
      price: centsToEtb(p.priceCents).toFixed(2),
      availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(p.ratingCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.ratingAverage, reviewCount: p.ratingCount } } : {}),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ProductDetailView product={p} />
    </>
  );
}
