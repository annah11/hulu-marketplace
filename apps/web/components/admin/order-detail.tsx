"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { api } from "@/lib/api";
import type { Order, OrderItem, PaymentSummary } from "@/lib/types";
import { formatDate, money } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardHeader, PageHeader } from "../ui/card";
import { Skeleton } from "../ui/skeleton";
import { ErrorState } from "../ui/states";
import { StatusBadge } from "../ui/status-badge";
import { Table, Td, Th } from "../ui/table";
import { RefundDialog, type RefundablePayment } from "./refund-dialog";

type AdminPayment = PaymentSummary & { requiresRefund: boolean; failureReason: string | null; providerReference: string | null; events: { id: string; source: string; eventType: string | null; outcome: string | null; signatureValid: boolean | null; createdAt: string }[] };
type AdminOrderData = Omit<Order, "items" | "payments"> & { buyer: { id: string; name: string; email: string; phone: string | null }; items: (OrderItem & { seller: { shopName: string } })[]; payments: AdminPayment[] };

export function AdminOrderDetail({ id }: { id: string }) {
  const order = useQuery({ queryKey: ["admin", "order", id], queryFn: () => api<AdminOrderData>(`/admin/orders/${id}`) });
  const [refunding, setRefunding] = useState<RefundablePayment | null>(null);
  if (order.isLoading) return <Skeleton className="h-96" />;
  if (order.isError || !order.data) return <ErrorState error={order.error} onRetry={() => order.refetch()} />;
  const o = order.data;
  return (
    <>
      <Link href="/admin/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-primary"><ArrowLeft className="h-4 w-4" aria-hidden />Orders</Link>
      <PageHeader title={<span className="flex flex-wrap items-center gap-3">#{o.orderNumber} <StatusBadge status={o.status} /></span>} description={`Placed ${formatDate(o.createdAt, "EN", true)}${o.paidAt ? ` · paid ${formatDate(o.paidAt, "EN", true)}` : ""}`} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Items" />
            <Table>
              <thead><tr><Th>Product</Th><Th>Shop</Th><Th className="text-right">Qty</Th><Th className="text-right">Total</Th><Th>Fulfilment</Th></tr></thead>
              <tbody>{o.items.map((i) => (
                <tr key={i.id}><Td>{i.productName}{i.trackingNote && <p className="text-xs text-muted">{i.trackingNote}</p>}</Td><Td>{i.seller.shopName}</Td><Td className="text-right">{i.quantity}</Td><Td className="text-right">{money(i.lineTotalCents)}</Td><Td><StatusBadge status={i.fulfillmentStatus} /></Td></tr>
              ))}</tbody>
            </Table>
          </Card>
          {o.payments.map((p) => (
            <Card key={p.id}>
              <CardHeader
                title={<span className="flex flex-wrap items-center gap-2 font-mono text-sm">{p.txRef} <StatusBadge status={p.status} />{p.requiresRefund && <Badge tone="destructive">Needs refund</Badge>}</span>}
                description={`${money(p.amountCents)}${p.refundedCents ? ` · refunded ${money(p.refundedCents)}` : ""}${p.method ? ` · ${p.method}` : ""}${p.failureReason ? ` · ${p.failureReason}` : ""}`}
                action={p.status === "SUCCESS" && p.refundedCents < p.amountCents ? <Button size="sm" variant="outline" onClick={() => setRefunding(p)}>Refund</Button> : undefined}
              />
              <ol className="divide-y divide-border text-sm">
                {p.events.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2">
                    <span><Badge>{ev.source}</Badge> <span className="ml-1 text-muted">{ev.eventType ?? ""} {ev.outcome ? `→ ${ev.outcome}` : ""}</span>{ev.signatureValid === false && <Badge tone="destructive" className="ml-2">bad signature</Badge>}</span>
                    <time className="text-xs text-subtle">{formatDate(ev.createdAt, "EN", true)}</time>
                  </li>
                ))}
              </ol>
            </Card>
          ))}
        </div>
        <div className="space-y-4">
          <Card className="p-5 text-sm">
            <h2 className="mb-2 font-semibold">Buyer</h2>
            <p>{o.buyer.name}</p><p className="text-muted">{o.buyer.email}</p>{o.buyer.phone && <p className="text-muted">{o.buyer.phone}</p>}
          </Card>
          <Card className="p-5 text-sm">
            <h2 className="mb-2 font-semibold">Delivery</h2>
            <p>{o.shippingFullName} · {o.shippingPhone}</p>
            <p className="text-muted">{[o.shippingLine1, o.shippingSubCity, o.shippingCity].filter(Boolean).join(", ")}</p>
            {o.buyerNote && <p className="mt-2 text-muted italic">“{o.buyerNote}”</p>}
          </Card>
          <Card className="p-5 text-sm">
            <dl className="space-y-1">
              <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{money(o.subtotalCents)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{money(o.deliveryFeeCents)}</dd></div>
              <div className="flex justify-between font-bold"><dt>Total</dt><dd>{money(o.totalCents)}</dd></div>
            </dl>
            {o.cancelReason && <p className="mt-3 text-muted">Cancelled: {o.cancelReason}</p>}
          </Card>
        </div>
      </div>
      <RefundDialog payment={refunding} onClose={() => setRefunding(null)} />
    </>
  );
}
