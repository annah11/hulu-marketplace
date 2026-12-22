"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import type { SellerProfile, SellerStatus } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { ListToolbar, useAdminList } from "@/components/admin/list";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Textarea } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

type AdminSeller = SellerProfile & { user: { id: string; name: string; email: string }; _count: { products: number } };
type Decision = { seller: AdminSeller; status: Exclude<SellerStatus, "PENDING"> };

export default function AdminSellersPage() {
  const queryClient = useQueryClient();
  const list = useAdminList<AdminSeller[]>("/admin/sellers");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState("");
  const [viewing, setViewing] = useState<AdminSeller | null>(null);
  const decide = useMutation({
    mutationFn: (d: Decision) => api(`/admin/sellers/${d.seller.id}`, { method: "PATCH", body: { status: d.status, note: note || undefined } }),
    onSuccess: (_r, d) => { toast.success(`${d.seller.shopName}: ${d.status.toLowerCase()}`); setDecision(null); setNote(""); queryClient.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const rows = list.query.data?.data;
  return (
    <>
      <PageHeader title="Sellers" description="Approving a shop grants the seller role. Suspended shops disappear from the store." />
      <ListToolbar q={list.q} setQ={list.setQ} status={list.status} setStatus={list.setStatus} placeholder="Search shop, email or city" statuses={["PENDING", "APPROVED", "REJECTED", "SUSPENDED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() }))} />
      <Card>
        {list.query.isLoading ? <TableSkeleton /> : list.query.isError ? <ErrorState error={list.query.error} onRetry={() => list.query.refetch()} className="m-4" /> : !rows?.length ? <EmptyState title="No shops found" className="m-4 border-0" /> : (
          <Table>
            <thead><tr><Th>Shop</Th><Th>Owner</Th><Th>City</Th><Th>Products</Th><Th>Status</Th><Th>Applied</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <Td><button type="button" className="font-medium hover:text-primary" onClick={() => setViewing(s)}>{s.shopName}</button>{s.status === "APPROVED" && <Link href={`/shops/${s.slug}`} className="block text-xs text-primary hover:underline">/shops/{s.slug}</Link>}</Td>
                  <Td><p>{s.user.name}</p><p className="text-xs text-muted">{s.user.email}</p></Td>
                  <Td>{s.city}</Td>
                  <Td>{s._count.products}</Td>
                  <Td><StatusBadge status={s.status} /></Td>
                  <Td className="whitespace-nowrap">{formatDate(s.createdAt)}</Td>
                  <Td className="space-x-1 text-right whitespace-nowrap">
                    {s.status !== "APPROVED" && <Button size="sm" onClick={() => setDecision({ seller: s, status: "APPROVED" })}>Approve</Button>}
                    {s.status === "PENDING" && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDecision({ seller: s, status: "REJECTED" })}>Reject</Button>}
                    {s.status === "APPROVED" && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDecision({ seller: s, status: "SUSPENDED" })}>Suspend</Button>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={list.query.data?.meta} onPage={list.setPage} />
      <Dialog open={!!decision} onClose={() => setDecision(null)} title={decision ? `${decision.status === "APPROVED" ? "Approve" : decision.status === "REJECTED" ? "Reject" : "Suspend"} ${decision.seller.shopName}?` : ""} description={decision?.status === "APPROVED" ? "The owner becomes a seller and can list products immediately." : "The owner sees this note on their Sell page."}>
        <Field label="Note" optional>{(p) => <Textarea {...p} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDecision(null)}>Cancel</Button>
          <Button variant={decision?.status === "APPROVED" ? "primary" : "destructive"} loading={decide.isPending} onClick={() => decision && decide.mutate(decision)}>Confirm</Button>
        </div>
      </Dialog>
      <Dialog open={!!viewing} onClose={() => setViewing(null)} title={viewing?.shopName ?? ""} description={viewing?.description ?? undefined}>
        {viewing && (
          <dl className="grid grid-cols-[140px_1fr] gap-x-3 gap-y-2 text-sm">
            {([["Phone", viewing.phone], ["City", viewing.city], ["Address", viewing.address], ["TIN", viewing.tinNumber], ["Telegram", viewing.telegramChannel], ["Bank", viewing.bankName], ["Account name", viewing.bankAccountName], ["Account no.", viewing.bankAccountNumber], ["Review note", viewing.reviewNote]] as const).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{v || "—"}</dd></div>
            ))}
          </dl>
        )}
      </Dialog>
    </>
  );
}
