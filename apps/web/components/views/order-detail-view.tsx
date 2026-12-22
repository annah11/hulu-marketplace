"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, CreditCard, MapPin, Star } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { startPayment } from "@/lib/payments";
import type { Order, OrderItem } from "@/lib/types";
import { cn, formatDate, localized, money } from "@/lib/utils";
import { ProductImage } from "../product/product-image";
import { Button } from "../ui/button";
import { Card, CardHeader } from "../ui/card";
import { Dialog } from "../ui/dialog";
import { Field, Textarea } from "../ui/input";
import { RatingInput } from "../ui/rating";
import { Skeleton } from "../ui/skeleton";
import { ErrorState } from "../ui/states";
import { StatusBadge } from "../ui/status-badge";

const TIMELINE = ["PENDING_PAYMENT", "PAID", "PROCESSING", "SHIPPED", "DELIVERED"] as const;

export function OrderDetailView({ id }: { id: string }) {
  const { t, lang } = useI18n();
  const queryClient = useQueryClient();
  const order = useQuery({ queryKey: ["order", id], queryFn: () => api<Order>(`/orders/${id}`) });
  const [paying, setPaying] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState<OrderItem | null>(null);

  const refresh = (data: Order) => {
    queryClient.setQueryData(["order", id], data);
    queryClient.invalidateQueries({ queryKey: ["orders"] });
  };
  const cancel = useMutation({
    mutationFn: () => api<Order>(`/orders/${id}/cancel`, { body: { reason: reason || undefined } }),
    onSuccess: (data) => { refresh(data); setCancelOpen(false); toast.success(t("status.CANCELLED")); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const confirm = useMutation({
    mutationFn: () => api<Order>(`/orders/${id}/confirm-delivery`, { body: {} }),
    onSuccess: (data) => { refresh(data); toast.success(t("status.DELIVERED")); },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (order.isLoading) return <div className="container-page space-y-4 py-8"><Skeleton className="h-10 w-72" /><Skeleton className="h-64" /></div>;
  if (order.isError || !order.data) return <div className="container-page py-8"><ErrorState error={order.error} onRetry={() => order.refetch()} /></div>;
  const o = order.data;
  const stepIndex = TIMELINE.indexOf(o.status as (typeof TIMELINE)[number]);
  const payable = o.status === "PENDING_PAYMENT" && (!o.paymentDueAt || new Date(o.paymentDueAt) > new Date());

  return (
    <div className="container-page py-8">
      <Link href="/orders" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-primary"><ArrowLeft className="h-4 w-4" aria-hidden />{t("orders.title")}</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold">{t("orders.order")} #{o.orderNumber} <StatusBadge status={o.status} /></h1>
          <p className="mt-1 text-sm text-muted">{t("orders.placed")} {formatDate(o.createdAt, lang, true)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {payable && (
            <Button loading={paying} onClick={async () => { setPaying(true); try { await startPayment(o.id); } catch (err) { toast.error(errorMessage(err)); setPaying(false); } }}>
              <CreditCard className="h-4 w-4" aria-hidden />{t("orders.payNow")}
            </Button>
          )}
          {o.status === "PENDING_PAYMENT" && <Button variant="outline" onClick={() => setCancelOpen(true)}>{t("orders.cancel")}</Button>}
          {(o.status === "SHIPPED" || o.status === "PROCESSING") && (
            <Button variant="secondary" loading={confirm.isPending} onClick={() => confirm.mutate()}><Check className="h-4 w-4" aria-hidden />{t("orders.confirmDelivery")}</Button>
          )}
        </div>
      </div>

      {payable && o.paymentDueAt && (
        <p className="mb-6 rounded-md border border-warning/20 bg-warning-light px-4 py-3 text-sm text-warning">{t("orders.payBy")}: <strong>{formatDate(o.paymentDueAt, lang, true)}</strong></p>
      )}
      {o.status === "CANCELLED" && o.cancelReason && <p className="mb-6 rounded-md bg-surface-raised px-4 py-3 text-sm text-muted">{o.cancelReason}</p>}

      {stepIndex >= 0 && (
        <ol className="mb-8 grid grid-cols-5 gap-1" aria-label="Order progress">
          {TIMELINE.map((s, i) => (
            <li key={s} className="text-center">
              <div className={cn("h-1.5 rounded-full", i <= stepIndex ? "bg-primary" : "bg-border")} />
              <span className={cn("mt-2 block text-[11px] sm:text-xs", i <= stepIndex ? "font-semibold text-foreground" : "text-subtle")}>{t(`status.${s}` as MessageKey)}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <ul className="divide-y divide-border">
            {o.items.map((item) => (
              <li key={item.id} className="flex gap-4 p-4">
                <ProductImage src={item.imageUrl} alt="" className="h-20 w-20 shrink-0 rounded-md border border-border" />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      {item.product?.slug ? (
                        <Link href={`/products/${item.product.slug}`} className="font-semibold hover:text-primary">{localized(item.productName, item.productNameAm, lang)}</Link>
                      ) : (
                        <span className="font-semibold">{localized(item.productName, item.productNameAm, lang)}</span>
                      )}
                      {item.seller && <p className="text-xs text-muted">{item.seller.shopName}</p>}
                    </div>
                    <span className="shrink-0 font-semibold">{money(item.lineTotalCents, lang)}</span>
                  </div>
                  <p className="text-sm text-muted">{item.quantity} × {money(item.unitPriceCents, lang)}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {o.status !== "PENDING_PAYMENT" && <StatusBadge status={item.fulfillmentStatus} />}
                    {item.trackingNote && <span className="text-xs text-muted">{item.trackingNote}</span>}
                    {item.fulfillmentStatus === "DELIVERED" &&
                      (item.review ? (
                        <span className="inline-flex items-center gap-1 text-xs text-success"><Star className="h-3.5 w-3.5 fill-accent text-accent" aria-hidden />{t("orders.reviewed")}</span>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => setReviewing(item)}>{t("orders.review")}</Button>
                      ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title={t("checkout.summary")} />
            <dl className="space-y-2 p-5 text-sm">
              <div className="flex justify-between"><dt className="text-muted">{t("cart.subtotal")}</dt><dd>{money(o.subtotalCents, lang)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{t("cart.delivery")}</dt><dd>{o.deliveryFeeCents ? money(o.deliveryFeeCents, lang) : t("cart.free")}</dd></div>
              <div className="flex justify-between border-t border-border pt-2 text-base font-bold"><dt>{t("cart.total")}</dt><dd>{money(o.totalCents, lang)}</dd></div>
            </dl>
          </Card>
          <Card className="p-5 text-sm">
            <h2 className="mb-2 flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4 text-primary" aria-hidden />{t("orders.shipTo")}</h2>
            <p>{o.shippingFullName} · {o.shippingPhone}</p>
            <p className="text-muted">{[o.shippingLine1, o.shippingSubCity, o.shippingCity].filter(Boolean).join(", ")}</p>
            {o.shippingNotes && <p className="mt-1 text-muted">{o.shippingNotes}</p>}
          </Card>
          {o.payments.length > 0 && (
            <Card className="p-5 text-sm">
              <h2 className="mb-2 flex items-center gap-2 font-semibold"><CreditCard className="h-4 w-4 text-primary" aria-hidden />{t("orders.payment")}</h2>
              <ul className="space-y-2">
                {o.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs text-muted">{p.txRef}</span>
                    <StatusBadge status={p.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      <Dialog open={cancelOpen} onClose={() => setCancelOpen(false)} title={t("orders.cancel")}>
        <Field label="Reason" optional optionalLabel={t("common.optional")}>{(p) => <Textarea {...p} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>{t("common.back")}</Button>
          <Button variant="destructive" loading={cancel.isPending} onClick={() => cancel.mutate()}>{t("orders.cancel")}</Button>
        </div>
      </Dialog>
      {reviewing && <ReviewDialog item={reviewing} onClose={() => setReviewing(null)} onDone={() => { setReviewing(null); order.refetch(); }} />}
    </div>
  );
}

function ReviewDialog({ item, onClose, onDone }: { item: OrderItem; onClose: () => void; onDone: () => void }) {
  const { t, lang } = useI18n();
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const submit = useMutation({
    mutationFn: () => api("/reviews", { body: { orderItemId: item.id, rating, comment: comment || undefined } }),
    onSuccess: () => { toast.success(t("orders.reviewed")); onDone(); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <Dialog open onClose={onClose} title={t("orders.review")} description={localized(item.productName, item.productNameAm, lang)}>
      <RatingInput value={rating} onChange={setRating} />
      <Field label={t("product.reviews")} optional optionalLabel={t("common.optional")} className="mt-4">{(p) => <Textarea {...p} rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        <Button loading={submit.isPending} onClick={() => submit.mutate()}>{t("common.save")}</Button>
      </div>
    </Dialog>
  );
}
