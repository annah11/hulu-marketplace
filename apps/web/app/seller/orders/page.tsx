"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FULFILLMENT_TRANSITIONS, type FulfillmentStatus } from "@mnalesh/validators";
import { MapPin, Phone, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, request } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { SellerOrder } from "@/lib/seller-types";
import type { OrderItem } from "@/lib/types";
import { cn, formatDate, money } from "@/lib/utils";
import { ProductImage } from "@/components/product/product-image";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All" },
  { value: "PENDING", label: "New" },
  { value: "PROCESSING", label: "Processing" },
  { value: "SHIPPED", label: "Shipped" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "CANCELLED", label: "Cancelled" },
];

const ACTION_LABEL: Record<FulfillmentStatus, string> = {
  PENDING: "Pending",
  PROCESSING: "Start processing",
  SHIPPED: "Mark shipped",
  DELIVERED: "Mark delivered",
  CANCELLED: "Cancel item",
};

export default function SellerOrdersPage() {
  const { lang } = useI18n();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState("PENDING");
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<{ item: OrderItem; to: FulfillmentStatus } | null>(null);
  const [note, setNote] = useState("");
  const orders = useQuery({
    queryKey: ["seller", "orders", { status, page }],
    queryFn: () => request<SellerOrder[]>("/seller/orders", { query: { status, page, pageSize: 10 } }),
    placeholderData: keepPreviousData,
  });
  const update = useMutation({
    mutationFn: (a: { item: OrderItem; to: FulfillmentStatus }) => api(`/seller/order-items/${a.item.id}`, { method: "PATCH", body: { status: a.to, trackingNote: note || undefined } }),
    onSuccess: (_d, a) => {
      toast.success(`${a.item.productName}: ${a.to.toLowerCase()}`);
      setAction(null);
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["seller"] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader title="Orders" description="Only paid orders appear here. Ship each item, then mark it delivered." />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter by fulfilment status">
        {FILTERS.map((f) => (
          <button key={f.value || "all"} role="tab" aria-selected={status === f.value} onClick={() => { setStatus(f.value); setPage(1); }} className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium", status === f.value ? "border-primary bg-primary text-white" : "border-border bg-surface text-muted hover:text-foreground")}>
            {f.label}
          </button>
        ))}
      </div>
      {orders.isLoading ? (
        <div className="space-y-3">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : orders.isError ? (
        <ErrorState error={orders.error} onRetry={() => orders.refetch()} />
      ) : !orders.data?.data.length ? (
        <EmptyState icon={<ShoppingBag className="h-7 w-7" aria-hidden />} title="No orders here" description={status === "PENDING" ? "New paid orders will show up here." : "Try another filter."} />
      ) : (
        <ul className="space-y-4">
          {orders.data.data.map((o) => (
            <li key={o.id}>
              <Card>
                <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="font-semibold">#{o.orderNumber} <span className="font-normal text-muted">· paid {formatDate(o.paidAt, lang, true)}</span></p>
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden />{o.shipping.fullName} — {[o.shipping.line1, o.shipping.subCity, o.shipping.city].filter(Boolean).join(", ")}</p>
                    <a href={`tel:${o.shipping.phone}`} className="mt-0.5 flex items-center gap-1.5 text-sm text-primary"><Phone className="h-3.5 w-3.5" aria-hidden />{o.shipping.phone}</a>
                    {(o.shipping.notes || o.buyerNote) && <p className="mt-1 text-sm text-muted italic">“{[o.shipping.notes, o.buyerNote].filter(Boolean).join(" · ")}”</p>}
                  </div>
                  <p className="text-lg font-bold">{money(o.sellerTotalCents, lang)}</p>
                </div>
                <ul className="divide-y divide-border">
                  {o.items.map((item) => (
                    <li key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <ProductImage src={item.imageUrl} alt="" className="h-12 w-12 shrink-0 rounded-md" />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.quantity} × {item.productName}</p>
                          <p className="text-xs text-muted">{money(item.lineTotalCents, lang)}{item.trackingNote ? ` · ${item.trackingNote}` : ""}</p>
                        </div>
                        <StatusBadge status={item.fulfillmentStatus} />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {FULFILLMENT_TRANSITIONS[item.fulfillmentStatus].map((to) => (
                          <Button key={to} size="sm" variant={to === "CANCELLED" ? "ghost" : "outline"} className={to === "CANCELLED" ? "text-destructive" : undefined} onClick={() => { setAction({ item, to }); setNote(item.trackingNote ?? ""); }}>
                            {ACTION_LABEL[to]}
                          </Button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
      <Pagination meta={orders.data?.meta} onPage={setPage} />
      <Dialog
        open={!!action}
        onClose={() => setAction(null)}
        title={action ? ACTION_LABEL[action.to] : ""}
        description={action?.to === "CANCELLED" ? "The stock is returned and the buyer is refunded for this item by the Mnalesh team." : action ? `${action.item.quantity} × ${action.item.productName}` : undefined}
      >
        <Field label={action?.to === "SHIPPED" ? "Tracking / courier note" : "Note for the buyer"} optional>{(p) => <Input {...p} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={action?.to === "SHIPPED" ? "e.g. Sent with Zemen courier, ref 1234" : ""} />}</Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setAction(null)}>Back</Button>
          <Button variant={action?.to === "CANCELLED" ? "destructive" : "primary"} loading={update.isPending} onClick={() => action && update.mutate(action)}>Confirm</Button>
        </div>
      </Dialog>
    </>
  );
}
