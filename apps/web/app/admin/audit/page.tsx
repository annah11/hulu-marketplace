"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { request } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, PageHeader } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Table, Td, Th } from "@/components/ui/table";

interface AuditEntry { id: string; action: string; entityType: string; entityId: string | null; metadata: unknown; createdAt: string; actor: { name: string; email: string } | null }

export default function AdminAuditPage() {
  const [page, setPage] = useState(1);
  const logs = useQuery({ queryKey: ["admin", "audit", page], queryFn: () => request<AuditEntry[]>("/admin/audit-logs", { query: { page, pageSize: 30 } }), placeholderData: keepPreviousData });
  return (
    <>
      <PageHeader title="Audit log" description="Every privileged action (approvals, moderation, refunds, settings) with who did it." />
      <Card>
        {logs.isLoading ? <TableSkeleton /> : logs.isError ? <ErrorState error={logs.error} onRetry={() => logs.refetch()} className="m-4" /> : !logs.data?.data.length ? <EmptyState title="Nothing logged yet" className="m-4 border-0" /> : (
          <Table>
            <thead><tr><Th>When</Th><Th>Actor</Th><Th>Action</Th><Th>Entity</Th><Th>Details</Th></tr></thead>
            <tbody>
              {logs.data.data.map((l) => (
                <tr key={l.id}>
                  <Td className="whitespace-nowrap">{formatDate(l.createdAt, "EN", true)}</Td>
                  <Td>{l.actor ? <><p>{l.actor.name}</p><p className="text-xs text-muted">{l.actor.email}</p></> : <span className="text-muted">System</span>}</Td>
                  <Td><Badge>{l.action}</Badge></Td>
                  <Td className="font-mono text-xs">{l.entityType}{l.entityId ? ` · ${l.entityId.slice(0, 10)}` : ""}</Td>
                  <Td className="max-w-[280px] truncate font-mono text-xs text-muted">{l.metadata ? JSON.stringify(l.metadata) : ""}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Pagination meta={logs.data?.meta} onPage={setPage} />
    </>
  );
}
