"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Package, ShoppingBag, Store, Users } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate, money } from "@/lib/utils";
import { Card, CardHeader, PageHeader, StatCard } from "@/components/ui/card";
import { ColumnChart } from "@/components/ui/column-chart";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

interface Stats {
  users: Record<string, number>;
  sellers: Record<string, number>;
  activeProducts: number;
  orders: Record<string, number>;
  grossMerchandiseValueCents: number;
  paidOrders: number;
  refundedCents: number;
  paymentsRequiringRefund: number;
  recentOrders: { id: string; orderNumber: string; status: string; totalCents: number; createdAt: string; buyer: { name: string } }[];
}
interface Report {
  byDay: { day: string; orders: number; revenue: number }[];
  byCategory: { category: string; units: number; revenue: number }[];
  bySeller: { shop: string; units: number; revenue: number }[];
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Fill missing days with zero so the chart has an honest, continuous time axis. */
function dailySeries(rows: Report["byDay"], from: string, to: string) {
  const byDay = new Map(rows.map((r) => [r.day.slice(0, 10), r]));
  const out = [];
  for (let d = new Date(`${from}T00:00:00Z`); iso(d) <= to; d = new Date(d.getTime() + 86_400_000)) {
    const r = byDay.get(iso(d));
    out.push({ key: iso(d), label: formatDate(iso(d)).replace(/ \d{4}$/, ""), value: r?.revenue ?? 0, detail: `${r?.orders ?? 0} paid orders` });
  }
  return out;
}

export default function AdminDashboard() {
  const today = new Date();
  const [from, setFrom] = useState(iso(new Date(today.getTime() - 29 * 86_400_000)));
  const [to, setTo] = useState(iso(today));
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: () => api<Stats>("/admin/stats") });
  const report = useQuery({
    queryKey: ["admin", "report", from, to],
    queryFn: () => api<Report>("/admin/reports/sales", { query: { from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` } }),
    enabled: from <= to,
  });

  if (stats.isLoading) return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>;
  if (stats.isError || !stats.data) return <ErrorState error={stats.error} onRetry={() => stats.refetch()} />;
  const s = stats.data;
  const totalUsers = Object.values(s.users).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHeader title="Marketplace overview" description="Revenue counts paid, non-refunded orders only." />
      {s.paymentsRequiringRefund > 0 && (
        <Link href="/admin/payments?status=REQUIRES_REFUND" className="mb-6 flex items-center gap-3 rounded-lg border border-destructive/30 bg-destructive-light p-4 text-sm text-destructive">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
          <span><strong>{s.paymentsRequiringRefund}</strong> payment{s.paymentsRequiringRefund === 1 ? "" : "s"} need a refund (cancelled after payment or paid twice). Review →</span>
        </Link>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Gross merchandise value" value={money(s.grossMerchandiseValueCents)} hint={`${s.paidOrders} paid orders`} icon={<Banknote className="h-4 w-4" />} />
        <StatCard label="Refunded" value={money(s.refundedCents)} icon={<Banknote className="h-4 w-4" />} />
        <StatCard label="Users" value={totalUsers} hint={`${s.users.BUYER ?? 0} buyers · ${s.users.SELLER ?? 0} sellers · ${s.users.ADMIN ?? 0} admins`} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Shops" value={s.sellers.APPROVED ?? 0} hint={s.sellers.PENDING ? <Link href="/admin/sellers" className="text-primary hover:underline">{s.sellers.PENDING} awaiting review →</Link> : "No pending applications"} icon={<Store className="h-4 w-4" />} />
        <StatCard label="Active products" value={s.activeProducts} icon={<Package className="h-4 w-4" />} />
        <StatCard label="Awaiting payment" value={s.orders.PENDING_PAYMENT ?? 0} icon={<ShoppingBag className="h-4 w-4" />} />
        <StatCard label="In fulfilment" value={(s.orders.PAID ?? 0) + (s.orders.PROCESSING ?? 0) + (s.orders.SHIPPED ?? 0)} icon={<ShoppingBag className="h-4 w-4" />} />
        <StatCard label="Delivered" value={s.orders.DELIVERED ?? 0} icon={<ShoppingBag className="h-4 w-4" />} />
      </div>

      <Card className="mt-6 p-5">
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">From <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-40" /></label>
          <label className="text-sm">To <Input type="date" value={to} min={from} max={iso(today)} onChange={(e) => setTo(e.target.value)} className="mt-1 w-40" /></label>
        </div>
        {report.isLoading ? <Skeleton className="h-52" /> : report.isError ? <ErrorState error={report.error} onRetry={() => report.refetch()} /> : report.data && (
          <ColumnChart title="Paid revenue per day (ETB)" axisDivisor={100} format={(v) => money(v)} data={dailySeries(report.data.byDay, from, to)} />
        )}
      </Card>

      {report.data && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Revenue by category" />
            <Table><thead><tr><Th>Category</Th><Th className="text-right">Units</Th><Th className="text-right">Revenue</Th></tr></thead>
              <tbody>{report.data.byCategory.length === 0 ? <tr><Td colSpan={3} className="text-muted">No sales in this period.</Td></tr> : report.data.byCategory.map((r) => <tr key={r.category}><Td>{r.category}</Td><Td className="text-right">{r.units}</Td><Td className="text-right font-semibold">{money(r.revenue)}</Td></tr>)}</tbody>
            </Table>
          </Card>
          <Card>
            <CardHeader title="Top shops" />
            <Table><thead><tr><Th>Shop</Th><Th className="text-right">Units</Th><Th className="text-right">Revenue</Th></tr></thead>
              <tbody>{report.data.bySeller.length === 0 ? <tr><Td colSpan={3} className="text-muted">No sales in this period.</Td></tr> : report.data.bySeller.map((r) => <tr key={r.shop}><Td>{r.shop}</Td><Td className="text-right">{r.units}</Td><Td className="text-right font-semibold">{money(r.revenue)}</Td></tr>)}</tbody>
            </Table>
          </Card>
        </div>
      )}

      <Card className="mt-6">
        <CardHeader title="Recent orders" action={<Link href="/admin/orders" className="text-sm font-semibold text-primary hover:underline">All orders</Link>} />
        <Table>
          <thead><tr><Th>Order</Th><Th>Buyer</Th><Th>Placed</Th><Th>Status</Th><Th className="text-right">Total</Th></tr></thead>
          <tbody>
            {s.recentOrders.map((o) => (
              <tr key={o.id}>
                <Td><Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">#{o.orderNumber}</Link></Td>
                <Td>{o.buyer.name}</Td>
                <Td className="whitespace-nowrap">{formatDate(o.createdAt, "EN", true)}</Td>
                <Td><StatusBadge status={o.status} /></Td>
                <Td className="text-right font-semibold whitespace-nowrap">{money(o.totalCents)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
