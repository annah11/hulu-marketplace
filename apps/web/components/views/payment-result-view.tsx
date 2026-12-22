"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { startPayment } from "@/lib/payments";
import type { VerificationOutcome } from "@/lib/types";
import { Button, buttonClasses } from "../ui/button";
import { Card } from "../ui/card";
import { ErrorState } from "../ui/states";

const MAX_POLLS = 6;

/**
 * Landing page after Chapa's hosted checkout. The redirect itself proves nothing — this page asks
 * the API to verify the transaction with Chapa and shows whatever the server concludes.
 */
export function PaymentResultView() {
  const { t } = useI18n();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const txRef = params.get("tx_ref") ?? params.get("trx_ref") ?? "";
  const orderId = params.get("order") ?? "";
  const [polls, setPolls] = useState(0);
  const [retrying, setRetrying] = useState(false);

  const verify = useQuery({
    queryKey: ["verify", txRef],
    queryFn: async () => {
      const result = await api<VerificationOutcome>(`/payments/verify/${encodeURIComponent(txRef)}`);
      setPolls((n) => n + 1);
      if (result.paymentStatus === "SUCCESS") {
        queryClient.invalidateQueries({ queryKey: ["orders"] });
        queryClient.invalidateQueries({ queryKey: ["order", result.orderId] });
      }
      return result;
    },
    enabled: !!txRef,
    refetchInterval: (q) => (q.state.data?.paymentStatus === "PENDING" && polls < MAX_POLLS ? 3000 : false),
  });

  const retry = async (id: string) => {
    setRetrying(true);
    try {
      await startPayment(id);
    } catch (err) {
      toast.error(errorMessage(err));
      setRetrying(false);
    }
  };

  if (!txRef) {
    return (
      <div className="container-page py-12">
        <ErrorState error={new Error("missing")} />
      </div>
    );
  }

  const status = verify.data?.paymentStatus;
  const id = verify.data?.orderId ?? orderId;
  const view =
    verify.isLoading || (status === "PENDING" && polls < MAX_POLLS)
      ? { icon: <Loader2 className="h-12 w-12 animate-spin text-primary" aria-hidden />, title: t("result.verifying"), text: t("result.verifyingText") }
      : status === "SUCCESS"
        ? { icon: <CheckCircle2 className="h-12 w-12 text-success" aria-hidden />, title: t("result.success"), text: t("result.successText") }
        : status === "PENDING"
          ? { icon: <Clock className="h-12 w-12 text-warning" aria-hidden />, title: t("result.pending"), text: t("result.pendingText") }
          : { icon: <XCircle className="h-12 w-12 text-destructive" aria-hidden />, title: t("result.failed"), text: t("result.failedText") };

  return (
    <div className="container-page flex justify-center py-12">
      <Card className="w-full max-w-lg p-8 text-center">
        {verify.isError ? (
          <ErrorState error={verify.error} onRetry={() => verify.refetch()} />
        ) : (
          <div role="status" aria-live="polite">
            <div className="flex justify-center">{view.icon}</div>
            <h1 className="mt-4 text-2xl font-bold">{view.title}</h1>
            <p className="mt-2 text-muted">{view.text}</p>
            <p className="mt-3 font-mono text-xs text-subtle">{txRef}</p>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {id && <Link href={`/orders/${id}`} className={buttonClasses(status === "SUCCESS" ? "primary" : "outline")}>{t("result.viewOrder")}</Link>}
          {status === "PENDING" && polls >= MAX_POLLS && (
            <Button variant="outline" onClick={() => { setPolls(0); verify.refetch(); }}>{t("result.checkAgain")}</Button>
          )}
          {(status === "FAILED" || status === "CANCELLED") && verify.data?.orderStatus === "PENDING_PAYMENT" && id && (
            <Button onClick={() => retry(id)} loading={retrying}>{t("result.retry")}</Button>
          )}
        </div>
      </Card>
    </div>
  );
}
