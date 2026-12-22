"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, request } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { SellerProductRow } from "@/lib/seller-types";
import { useDebouncedValue } from "@/lib/use-debounce";
import { money } from "@/lib/utils";
import { ProductImage } from "@/components/product/product-image";
import { Button, buttonClasses } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

export default function SellerProductsPage() {
  const { lang } = useI18n();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<SellerProductRow | null>(null);
  const debouncedQ = useDebouncedValue(q.trim(), 300);
  const products = useQuery({
    queryKey: ["seller", "products", { q: debouncedQ, status, page }],
    queryFn: () => request<SellerProductRow[]>("/seller/products", { query: { q: debouncedQ, status, page, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/seller/products/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Product deleted");
      setDeleting(null);
      queryClient.invalidateQueries({ queryKey: ["seller"] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader title="Products" description="Create, edit and manage stock for your listings." action={<Link href="/seller/products/new" className={buttonClasses("primary", "sm")}><Plus className="h-4 w-4" aria-hidden />Add product</Link>} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input type="search" placeholder="Search by name or SKU" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="sm:max-w-xs" />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status" className="sm:w-44">
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="DRAFT">Draft</option>
          <option value="ARCHIVED">Archived</option>
        </Select>
      </div>
      <Card>
        {products.isLoading ? (
          <TableSkeleton />
        ) : products.isError ? (
          <ErrorState error={products.error} onRetry={() => products.refetch()} className="m-4" />
        ) : !products.data?.data.length ? (
          <EmptyState icon={<Package className="h-7 w-7" aria-hidden />} title={debouncedQ || status ? "No matching products" : "No products yet"} description="Products you add appear here and, once active, in search." action={<Link href="/seller/products/new" className={buttonClasses("primary")}>Add your first product</Link>} className="m-4 border-0" />
        ) : (
          <Table>
            <thead><tr><Th>Product</Th><Th>Price</Th><Th>Stock</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {products.data.data.map((p) => (
                <tr key={p.id}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <ProductImage src={p.imageUrl} alt="" className="h-10 w-10 shrink-0 rounded-md" />
                      <div className="min-w-0">
                        <Link href={`/seller/products/${p.id}`} className="block truncate font-medium hover:text-primary">{p.name}</Link>
                        <span className="text-xs text-muted">{p.category.nameEn}{p.sku ? ` · ${p.sku}` : ""}</span>
                        {p.moderationNote && <span className="block text-xs text-destructive">{p.moderationNote}</span>}
                      </div>
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap">{money(p.priceCents, lang)}</Td>
                  <Td className={p.stock === 0 ? "font-semibold text-destructive" : p.stock <= 5 ? "font-semibold text-warning" : ""}>{p.stock}</Td>
                  <Td><StatusBadge status={p.status} /></Td>
                  <Td className="text-right whitespace-nowrap">
                    <Link href={`/seller/products/${p.id}`} className={buttonClasses("ghost", "sm")}>Edit</Link>
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(p)}>Delete</Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={products.data?.meta} onPage={setPage} />
      <Dialog open={!!deleting} onClose={() => setDeleting(null)} title="Delete product?" description={`“${deleting?.name}” will be removed from the store. Past orders keep their records.`}>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="destructive" loading={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>Delete</Button>
        </div>
      </Dialog>
    </>
  );
}
