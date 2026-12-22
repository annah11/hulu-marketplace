"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

interface Synonym { id: string; term: string; synonyms: string[]; isActive: boolean; updatedAt: string }

export default function AdminSearchPage() {
  const queryClient = useQueryClient();
  const synonyms = useQuery({ queryKey: ["admin", "synonyms"], queryFn: () => api<Synonym[]>("/admin/search/synonyms") });
  const [editing, setEditing] = useState<Synonym | "new" | null>(null);
  const [draft, setDraft] = useState({ term: "", synonyms: "", isActive: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [probe, setProbe] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "synonyms"] });

  const open = (s: Synonym | "new") => {
    setEditing(s);
    setErrors({});
    setDraft(s === "new" ? { term: "", synonyms: "", isActive: true } : { term: s.term, synonyms: s.synonyms.join(", "), isActive: s.isActive });
  };
  const save = useMutation({
    mutationFn: () => (editing === "new" ? api("/admin/search/synonyms", { body: draft }) : api(`/admin/search/synonyms/${(editing as Synonym).id}`, { method: "PATCH", body: draft })),
    onSuccess: () => { toast.success("Saved — search uses it within a minute"); setEditing(null); refresh(); },
    onError: (err) => { setErrors(fieldErrors(err)); toast.error(errorMessage(err)); },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/admin/search/synonyms/${id}`, { method: "DELETE" }), onSuccess: refresh, onError: (err) => toast.error(errorMessage(err)) });
  const reindex = useMutation({
    mutationFn: () => api<{ reindexed: number }>("/admin/search/reindex", { body: {} }),
    onSuccess: (r) => toast.success(`Reindexed ${r.reindexed} products`),
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeader
        title="Search vocabulary"
        description="Synonym groups extend the built-in English ↔ Amharic dictionary. A term matches any of its synonyms (e.g. “chama” → shoes, ጫማ, sneakers)."
        action={<>
          <Button size="sm" variant="outline" loading={reindex.isPending} onClick={() => reindex.mutate()}><RefreshCw className="h-4 w-4" aria-hidden />Rebuild index</Button>
          <Button size="sm" onClick={() => open("new")}><Plus className="h-4 w-4" aria-hidden />Add group</Button>
        </>}
      />
      <Card className="mb-6">
        <CardHeader title="Try a search" description="Opens the storefront search in a new tab, so you can check how a query ranks." />
        <CardBody>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (probe.trim()) window.open(`/products?q=${encodeURIComponent(probe.trim())}`, "_blank", "noopener"); }}>
            <Input value={probe} onChange={(e) => setProbe(e.target.value)} placeholder="chama, ቡና, samsnug…" aria-label="Test query" className="max-w-sm" />
            <Button type="submit" variant="secondary">Search</Button>
          </form>
        </CardBody>
      </Card>
      <Card>
        {synonyms.isLoading ? <TableSkeleton /> : synonyms.isError ? <ErrorState error={synonyms.error} onRetry={() => synonyms.refetch()} className="m-4" /> : !synonyms.data?.length ? (
          <EmptyState title="No custom synonym groups" description="The built-in dictionary (docs/SEARCH_ENGINE.md) is always active. Add groups here for local brand names and slang." className="m-4 border-0" />
        ) : (
          <Table>
            <thead><tr><Th>Term</Th><Th>Synonyms</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {synonyms.data.map((s) => (
                <tr key={s.id}>
                  <Td className="font-medium">{s.term}</Td>
                  <Td className="text-muted">{s.synonyms.join(", ")}</Td>
                  <Td><StatusBadge status={s.isActive ? "ACTIVE" : "ARCHIVED"} /></Td>
                  <Td className="text-right whitespace-nowrap"><Button size="sm" variant="ghost" onClick={() => open(s)}>Edit</Button><Button size="sm" variant="ghost" className="text-destructive" onClick={() => remove.mutate(s.id)}>Delete</Button></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <p className="mt-4 text-sm text-muted">How matching works is documented in <Link href="/help" className="text-primary hover:underline">the help centre</Link> and in docs/SEARCH_ENGINE.md.</p>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New synonym group" : "Edit synonym group"}>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Term" error={errors.term}>{(p) => <Input {...p} value={draft.term} onChange={(e) => setDraft((d) => ({ ...d, term: e.target.value }))} />}</Field>
          <Field label="Synonyms" hint="Comma-separated, any script" error={errors.synonyms}>{(p) => <Input {...p} value={draft.synonyms} onChange={(e) => setDraft((d) => ({ ...d, synonyms: e.target.value }))} />}</Field>
          <Checkbox label="Active" checked={draft.isActive} onChange={(e) => setDraft((d) => ({ ...d, isActive: e.target.checked }))} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" loading={save.isPending}>Save</Button></div>
        </form>
      </Dialog>
    </>
  );
}
