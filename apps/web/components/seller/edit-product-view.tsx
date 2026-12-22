"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { SellerProductDetail } from "@/lib/seller-types";
import { formatDate } from "@/lib/utils";
import { Button, buttonClasses } from "../ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "../ui/card";
import { Field, Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { ErrorState } from "../ui/states";
import { StatusBadge } from "../ui/status-badge";
import { ProductForm } from "./product-form";

export function EditProductView({ id }: { id: string }) {
  const product = useQuery({ queryKey: ["seller", "product", id], queryFn: () => api<SellerProductDetail>(`/seller/products/${id}`) });
  if (product.isLoading) return <div className="space-y-4"><Skeleton className="h-10 w-72" /><Skeleton className="h-96" /></div>;
  if (product.isError || !product.data) return <ErrorState error={product.error} onRetry={() => product.refetch()} />;
  const p = product.data;
  return (
    <>
      <Link href="/seller/products" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-primary"><ArrowLeft className="h-4 w-4" aria-hidden />Products</Link>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{p.name} <StatusBadge status={p.status} /></span>}
        description={p.moderationNote ? `Moderation note: ${p.moderationNote}` : `Last updated ${formatDate(p.updatedAt, "EN", true)}`}
        action={p.status === "ACTIVE" ? <Link href={`/products/${p.slug}`} className={buttonClasses("outline", "sm")}><ExternalLink className="h-4 w-4" aria-hidden />View in store</Link> : undefined}
      />
      <ProductForm key={p.updatedAt} product={p} />
      <StockPanel product={p} />
    </>
  );
}

function StockPanel({ product }: { product: SellerProductDetail }) {
  const queryClient = useQueryClient();
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const adjust = useMutation({
    mutationFn: () => api(`/seller/products/${product.id}/stock`, { method: "PATCH", body: { delta: Number(delta), note: note || undefined } }),
    onSuccess: () => {
      toast.success("Stock updated");
      setDelta("");
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["seller"] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const valid = delta !== "" && Number.isInteger(Number(delta)) && Number(delta) !== 0 && product.stock + Number(delta) >= 0;
  return (
    <Card className="mt-6">
      <CardHeader title="Stock" description={`Currently ${product.stock} in stock. Use a positive number to add units, negative to remove.`} />
      <CardBody>
        <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); if (valid) adjust.mutate(); }}>
          <Field label="Change" className="sm:w-40">{(p) => <Input {...p} type="number" step={1} placeholder="+10 or -2" value={delta} onChange={(e) => setDelta(e.target.value)} />}</Field>
          <Field label="Note" optional className="flex-1">{(p) => <Input {...p} maxLength={200} placeholder="New delivery, damaged item…" value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          <Button type="submit" disabled={!valid} loading={adjust.isPending}>Update stock</Button>
        </form>
        {product.stockMovements.length > 0 && (
          <div className="mt-5">
            <h3 className="mb-2 text-sm font-semibold">Recent stock movements</h3>
            <ul className="divide-y divide-border text-sm">
              {product.stockMovements.map((m) => (
                <li key={m.id} className="flex justify-between gap-3 py-2">
                  <span className="text-muted">{formatDate(m.createdAt, "EN", true)} · {m.reason.replace(/_/g, " ").toLowerCase()}{m.note ? ` — ${m.note}` : ""}</span>
                  <span className={m.delta < 0 ? "font-semibold text-destructive" : "font-semibold text-success"}>{m.delta > 0 ? "+" : ""}{m.delta} → {m.quantityAfter}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
