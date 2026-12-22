import type { Metadata } from "next";
import { RequireAuth } from "@/components/require-auth";
import { CheckoutView } from "@/components/views/checkout-view";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

export default function CheckoutPage() {
  return (
    <RequireAuth>
      <CheckoutView />
    </RequireAuth>
  );
}
