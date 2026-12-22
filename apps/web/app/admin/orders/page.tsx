"use client";

import Link from "next/link";
import { ORDER_STATUSES } from "@mnalesh/validators";
import { formatDate, money } from "@/lib/utils";
import { ListToolbar, useAdminList } from "@/components/admin/list";
import { Card, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

interface AdminOrder { id: string; orderNumber: string; status: string; totalCents: number; createdAt: string; paidAt: string | null; buyer: { name: string; email: string }; _count: { items: number } }

export default function AdminOrdersPage() {
  const list = useAdminList<AdminOrder[]>("/admin/orders");
  const rows = list.query.data?.data;
  return (
    <>
      <PageHeader title="Orders" />
      <ListToolbar q={list.q} setQ={list.setQ} status={list.status} setStatus={list.setStatus} placeholder="Order number, buyer email or phone" statuses={ORDER_STATUSES.map((s) => ({ value: s, label: s.replace("_", " ").toLowerCase() }))} />
      <Card>
        {list.query.isLoading ? <TableSkeleton /> : list.query.isError ? <ErrorState error={list.query.error} onRetry={() => list.query.refetch()} className="m-4" /> : !rows?.length ? <EmptyState title="No orders found" className="m-4 border-0" /> : (
          <Table>
            <thead><tr><Th>Order</Th><Th>Buyer</Th><Th>Items</Th><Th>Placed</Th><Th>Paid</Th><Th>Status</Th><Th className="text-right">Total</Th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <Td><Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">#{o.orderNumber}</Link></Td>
                  <Td><p>{o.buyer.name}</p><p className="text-xs text-muted">{o.buyer.email}</p></Td>
                  <Td>{o._count.items}</Td>
                  <Td className="whitespace-nowrap">{formatDate(o.createdAt, "EN", true)}</Td>
                  <Td className="whitespace-nowrap">{o.paidAt ? formatDate(o.paidAt, "EN", true) : "—"}</Td>
                  <Td><StatusBadge status={o.status} /></Td>
                  <Td className="text-right font-semibold whitespace-nowrap">{money(o.totalCents)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={list.query.data?.meta} onPage={list.setPage} />
    </>
  );
}
