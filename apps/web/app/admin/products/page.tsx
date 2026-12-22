"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { ProductStatus } from "@/lib/types";
import { formatDate, money } from "@/lib/utils";
import { ListToolbar, useAdminList } from "@/components/admin/list";
import { ProductImage } from "@/components/product/product-image";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

interface AdminProduct {
  id: string; slug: string; name: string; nameAm: string | null; priceCents: number; stock: number; status: ProductStatus; moderationNote: string | null; createdAt: string;
  images: { url: string }[]; seller: { shopName: string; slug: string }; category: { nameEn: string };
}

export default function AdminProductsPage() {
  const queryClient = useQueryClient();
  const list = useAdminList<AdminProduct[]>("/admin/products");
  const [archiving, setArchiving] = useState<AdminProduct | null>(null);
  const [note, setNote] = useState("");
  const moderate = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "archive" | "restore" }) => api(`/admin/products/${id}`, { method: "PATCH", body: { action, note: note || undefined } }),
    onSuccess: (_r, v) => { toast.success(v.action === "archive" ? "Product removed from store" : "Product restored"); setArchiving(null); setNote(""); queryClient.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const rows = list.query.data?.data;
  return (
    <>
      <PageHeader title="Product moderation" description="Archived products are hidden from buyers; the seller sees your note." />
      <ListToolbar q={list.q} setQ={list.setQ} status={list.status} setStatus={list.setStatus} placeholder="Search product or shop" statuses={[{ value: "ACTIVE", label: "Active" }, { value: "DRAFT", label: "Draft" }, { value: "ARCHIVED", label: "Archived" }]} />
      <Card>
        {list.query.isLoading ? <TableSkeleton /> : list.query.isError ? <ErrorState error={list.query.error} onRetry={() => list.query.refetch()} className="m-4" /> : !rows?.length ? <EmptyState title="No products found" className="m-4 border-0" /> : (
          <Table>
            <thead><tr><Th>Product</Th><Th>Shop</Th><Th>Price</Th><Th>Stock</Th><Th>Status</Th><Th>Listed</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <ProductImage src={p.images[0]?.url} alt="" className="h-10 w-10 shrink-0 rounded-md" />
                      <div className="min-w-0">
                        {p.status === "ACTIVE" ? <Link href={`/products/${p.slug}`} className="block truncate font-medium hover:text-primary">{p.name}</Link> : <span className="block truncate font-medium">{p.name}</span>}
                        <span className="text-xs text-muted">{p.category.nameEn}</span>
                        {p.moderationNote && <span className="block text-xs text-destructive">{p.moderationNote}</span>}
                      </div>
                    </div>
                  </Td>
                  <Td>{p.seller.shopName}</Td>
                  <Td className="whitespace-nowrap">{money(p.priceCents)}</Td>
                  <Td>{p.stock}</Td>
                  <Td><StatusBadge status={p.status} /></Td>
                  <Td className="whitespace-nowrap">{formatDate(p.createdAt)}</Td>
                  <Td className="text-right">
                    {p.status === "ARCHIVED" && p.moderationNote
                      ? <Button size="sm" variant="outline" loading={moderate.isPending} onClick={() => moderate.mutate({ id: p.id, action: "restore" })}>Restore</Button>
                      : p.status !== "ARCHIVED" && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setArchiving(p)}>Remove</Button>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={list.query.data?.meta} onPage={list.setPage} />
      <Dialog open={!!archiving} onClose={() => setArchiving(null)} title={`Remove “${archiving?.name}”?`} description="The product is archived and hidden from search. You can restore it later.">
        <Field label="Reason shown to the seller">{(p) => <Textarea {...p} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Prohibited item, misleading photos" />}</Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setArchiving(null)}>Cancel</Button>
          <Button variant="destructive" loading={moderate.isPending} onClick={() => archiving && moderate.mutate({ id: archiving.id, action: "archive" })}>Remove</Button>
        </div>
      </Dialog>
    </>
  );
}
