"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { request } from "@/lib/api";
import { useDebouncedValue } from "@/lib/use-debounce";
import { Input, Select } from "../ui/input";

/** Paginated, searchable, status-filterable admin list backed by `adminListQuerySchema`. */
export function useAdminList<T>(path: string, extra: Record<string, string> = {}) {
  const [q, setQ] = useState("");
  // Deep links such as /admin/payments?status=REQUIRES_REFUND preselect the filter.
  const [status, setStatus] = useState(() => (typeof window === "undefined" ? "" : (new URLSearchParams(window.location.search).get("status") ?? "")));
  const [page, setPage] = useState(1);
  const debounced = useDebouncedValue(q.trim(), 300);
  const query = useQuery({
    queryKey: ["admin", path, { q: debounced, status, page, ...extra }],
    queryFn: () => request<T>(path, { query: { q: debounced, status, page, pageSize: 20, ...extra } }),
    placeholderData: keepPreviousData,
  });
  return {
    query,
    q,
    status,
    page,
    setPage,
    setQ: (v: string) => { setQ(v); setPage(1); },
    setStatus: (v: string) => { setStatus(v); setPage(1); },
  };
}

export function ListToolbar({ q, setQ, status, setStatus, statuses, placeholder, children }: { q: string; setQ: (v: string) => void; status?: string; setStatus?: (v: string) => void; statuses?: { value: string; label: string }[]; placeholder: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
      <Input type="search" placeholder={placeholder} aria-label={placeholder} value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-xs" />
      {statuses && setStatus && (
        <Select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className="sm:w-52">
          <option value="">All statuses</option>
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
      )}
      {children}
    </div>
  );
}
