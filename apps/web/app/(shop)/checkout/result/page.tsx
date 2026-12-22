import { Suspense } from "react";
import type { Metadata } from "next";
import { RequireAuth } from "@/components/require-auth";
import { Spinner } from "@/components/ui/states";
import { PaymentResultView } from "@/components/views/payment-result-view";

export const metadata: Metadata = { title: "Payment status", robots: { index: false } };

export default function PaymentResultPage() {
  return (
    <RequireAuth>
      <Suspense fallback={<Spinner />}>
        <PaymentResultView />
      </Suspense>
    </RequireAuth>
  );
}
