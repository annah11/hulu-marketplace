import type { Metadata } from "next";
import { RequireAuth } from "@/components/require-auth";
import { OrderDetailView } from "@/components/views/order-detail-view";

export const metadata: Metadata = { title: "Order", robots: { index: false } };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <RequireAuth>
      <OrderDetailView id={id} />
    </RequireAuth>
  );
}
