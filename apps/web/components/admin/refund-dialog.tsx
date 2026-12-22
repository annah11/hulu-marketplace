"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { money } from "@/lib/utils";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, Input, Textarea } from "../ui/input";

export interface RefundablePayment { id: string; txRef: string; amountCents: number; refundedCents: number }

/** Refund through Chapa. Leaving the amount empty refunds everything not yet refunded. */
export function RefundDialog({ payment, onClose }: { payment: RefundablePayment | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const remaining = payment ? payment.amountCents - payment.refundedCents : 0;
  const refund = useMutation({
    mutationFn: () => api(`/admin/payments/${payment!.id}/refund`, { body: { reason: reason || undefined, ...(amount ? { amount: Number(amount) } : {}) } }),
    onSuccess: () => { toast.success("Refund submitted to Chapa"); setAmount(""); setReason(""); onClose(); queryClient.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const invalid = amount !== "" && (!(Number(amount) > 0) || Math.round(Number(amount) * 100) > remaining);
  return (
    <Dialog open={!!payment} onClose={onClose} title="Refund payment" description={payment ? `${payment.txRef} · up to ${money(remaining)} refundable` : undefined}>
      <div className="space-y-3">
        <Field label="Amount (ETB)" optional hint="Leave empty for a full refund of the remaining amount." error={invalid ? `Enter between 0.01 and ${(remaining / 100).toFixed(2)}` : undefined}>{(p) => <Input {...p} type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
        <Field label="Reason" optional>{(p) => <Textarea {...p} rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="destructive" disabled={invalid || remaining <= 0} loading={refund.isPending} onClick={() => refund.mutate()}>Refund {amount ? money(Math.round(Number(amount) * 100)) : money(remaining)}</Button>
      </div>
    </Dialog>
  );
}
