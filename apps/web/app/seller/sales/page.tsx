"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { request } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { SaleRow } from "@/lib/seller-types";
import { formatDate, money } from "@/lib/utils";
import { Card, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

export default function SellerSalesPage() {
  const { lang } = useI18n();
  const [page, setPage] = useState(1);
  const sales = useQuery({
    queryKey: ["seller", "sales", page],
    queryFn: () => request<SaleRow[]>("/seller/sales", { query: { page, pageSize: 25 } }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader title="Sales history" description="Every paid line item from your shop, newest first." />
      <Card>
        {sales.isLoading ? (
          <TableSkeleton />
        ) : sales.isError ? (
          <ErrorState error={sales.error} onRetry={() => sales.refetch()} className="m-4" />
        ) : !sales.data?.data.length ? (
          <EmptyState icon={<BarChart3 className="h-7 w-7" aria-hidden />} title="No sales yet" description="Paid orders for your products will be listed here." className="m-4 border-0" />
        ) : (
          <Table>
            <thead><tr><Th>Date</Th><Th>Order</Th><Th>Product</Th><Th className="text-right">Qty</Th><Th className="text-right">Total</Th><Th>Fulfilment</Th></tr></thead>
            <tbody>
              {sales.data.data.map((s) => (
                <tr key={s.id}>
                  <Td className="whitespace-nowrap">{formatDate(s.order.paidAt, lang)}</Td>
                  <Td className="font-mono text-xs">#{s.order.orderNumber}</Td>
                  <Td className="max-w-[240px] truncate">{s.productName}</Td>
                  <Td className="text-right">{s.quantity}</Td>
                  <Td className="text-right font-semibold whitespace-nowrap">{money(s.lineTotalCents, lang)}</Td>
                  <Td><StatusBadge status={s.fulfillmentStatus} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={sales.data?.meta} onPage={setPage} />
    </>
  );
}
