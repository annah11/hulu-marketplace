"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { User, UserRole } from "@/lib/types";
import { formatDate } from "@/lib/utils";
import { ListToolbar, useAdminList } from "@/components/admin/list";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

type AdminUser = User & { orderCount: number; lastLoginAt: string | null };

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const list = useAdminList<AdminUser[]>("/admin/users");
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { role?: UserRole; status?: "ACTIVE" | "SUSPENDED" } }) => api(`/admin/users/${id}`, { method: "PATCH", body }),
    onSuccess: () => { toast.success("User updated"); queryClient.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const rows = list.query.data?.data;
  return (
    <>
      <PageHeader title="Users" description="Suspending a user signs them out everywhere. Seller role is granted by approving a shop." />
      <ListToolbar q={list.q} setQ={list.setQ} status={list.status} setStatus={list.setStatus} placeholder="Search name, email or phone" statuses={[{ value: "ACTIVE", label: "Active" }, { value: "SUSPENDED", label: "Suspended" }]} />
      <Card>
        {list.query.isLoading ? <TableSkeleton /> : list.query.isError ? <ErrorState error={list.query.error} onRetry={() => list.query.refetch()} className="m-4" /> : !rows?.length ? <EmptyState title="No users found" className="m-4 border-0" /> : (
          <Table>
            <thead><tr><Th>User</Th><Th>Role</Th><Th>Status</Th><Th>Orders</Th><Th>Joined</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <Td><p className="font-medium">{u.name}</p><p className="text-xs text-muted">{u.email}{u.phone ? ` · ${u.phone}` : ""}</p>{u.seller && <p className="text-xs text-muted">Shop: {u.seller.shopName} ({u.seller.status.toLowerCase()})</p>}</Td>
                  <Td>
                    <Select aria-label={`Role for ${u.name}`} value={u.role} disabled={u.id === me?.id || update.isPending} onChange={(e) => update.mutate({ id: u.id, body: { role: e.target.value as UserRole } })} className="h-8 w-28 text-xs">
                      <option value="BUYER">Buyer</option>
                      <option value="SELLER" disabled={u.seller?.status !== "APPROVED"}>Seller</option>
                      <option value="ADMIN">Admin</option>
                    </Select>
                  </Td>
                  <Td><StatusBadge status={u.status} /></Td>
                  <Td>{u.orderCount}</Td>
                  <Td className="whitespace-nowrap">{formatDate(u.createdAt)}</Td>
                  <Td className="text-right">
                    {u.id !== me?.id && (u.status === "ACTIVE"
                      ? <Button size="sm" variant="ghost" className="text-destructive" onClick={() => update.mutate({ id: u.id, body: { status: "SUSPENDED" } })}>Suspend</Button>
                      : <Button size="sm" variant="outline" onClick={() => update.mutate({ id: u.id, body: { status: "ACTIVE" } })}>Reactivate</Button>)}
                  </Td>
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
