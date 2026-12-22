"use client";

import { useState } from "react";
import Link from "next/link";
import { PAYMENT_STATUSES } from "@mnalesh/validators";
import type { PaymentSummary } from "@/lib/types";
import { formatDate, money } from "@/lib/utils";
import { ListToolbar, useAdminList } from "@/components/admin/list";
import { RefundDialog, type RefundablePayment } from "@/components/admin/refund-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

type AdminPayment = PaymentSummary & { requiresRefund: boolean; providerReference: string | null; failureReason: string | null; order: { id: string; orderNumber: string; status: string; buyer: { name: string; email: string } } };
interface PaymentsPage { items: AdminPayment[]; totals: { status: string; count: number; amountCents: number }[] }

export default function AdminPaymentsPage() {
  const list = useAdminList<PaymentsPage>("/admin/payments");
  const [refunding, setRefunding] = useState<RefundablePayment | null>(null);
  const data = list.query.data?.data;
  return (
    <>
      <PageHeader title="Payments" description="Every Chapa transaction. Payments are marked successful only after server-side verification." />
      {data && (
        <div className="mb-4 flex flex-wrap gap-2">
          {data.totals.map((t) => <Badge key={t.status} tone="neutral" className="py-1">{t.status.toLowerCase()}: {t.count} · {money(t.amountCents)}</Badge>)}
        </div>
      )}
      <ListToolbar q={list.q} setQ={list.setQ} status={list.status} setStatus={list.setStatus} placeholder="tx_ref, Chapa reference or order" statuses={[{ value: "REQUIRES_REFUND", label: "Needs refund" }, ...PAYMENT_STATUSES.map((s) => ({ value: s, label: s.toLowerCase() }))]} />
      <Card>
        {list.query.isLoading ? <TableSkeleton /> : list.query.isError ? <ErrorState error={list.query.error} onRetry={() => list.query.refetch()} className="m-4" /> : !data?.items.length ? <EmptyState title="No payments found" className="m-4 border-0" /> : (
          <Table>
            <thead><tr><Th>Reference</Th><Th>Order</Th><Th>Buyer</Th><Th>Created</Th><Th>Status</Th><Th className="text-right">Amount</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <Td><p className="font-mono text-xs">{p.txRef}</p>{p.providerReference && <p className="font-mono text-[11px] text-muted">{p.providerReference}</p>}{p.failureReason && <p className="text-xs text-muted">{p.failureReason}</p>}</Td>
                  <Td><Link href={`/admin/orders/${p.order.id}`} className="font-mono text-xs text-primary hover:underline">#{p.order.orderNumber}</Link><div className="mt-0.5"><StatusBadge status={p.order.status} /></div></Td>
                  <Td><p>{p.order.buyer.name}</p><p className="text-xs text-muted">{p.order.buyer.email}</p></Td>
                  <Td className="whitespace-nowrap">{formatDate(p.createdAt, "EN", true)}</Td>
                  <Td><div className="flex flex-col items-start gap-1"><StatusBadge status={p.status} />{p.requiresRefund && <Badge tone="destructive">Needs refund</Badge>}</div></Td>
                  <Td className="text-right whitespace-nowrap"><p className="font-semibold">{money(p.amountCents)}</p>{p.refundedCents > 0 && <p className="text-xs text-muted">−{money(p.refundedCents)} refunded</p>}</Td>
                  <Td className="text-right">{p.status === "SUCCESS" && p.refundedCents < p.amountCents && <Button size="sm" variant={p.requiresRefund ? "destructive" : "outline"} onClick={() => setRefunding(p)}>Refund</Button>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={list.query.data?.meta} onPage={list.setPage} />
      <RefundDialog payment={refunding} onClose={() => setRefunding(null)} />
    </>
  );
}
