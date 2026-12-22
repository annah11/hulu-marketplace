import type { Metadata } from "next";
import { RequireAuth } from "@/components/require-auth";
import { OrdersView } from "@/components/views/orders-view";

export const metadata: Metadata = { title: "My orders", robots: { index: false } };

export default function OrdersPage() {
  return (
    <RequireAuth>
      <OrdersView />
    </RequireAuth>
  );
}
