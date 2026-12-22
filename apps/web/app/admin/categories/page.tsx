"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { categorySchema } from "@mnalesh/validators";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { api, errorMessage } from "@/lib/api";
import { applyApiErrors } from "@/lib/forms";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { TableSkeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";
import { StatusBadge } from "@/components/ui/status-badge";
import { Table, Td, Th } from "@/components/ui/table";

type Values = z.input<typeof categorySchema>;
const FIELDS = ["nameEn", "nameAm", "slug", "descriptionEn", "descriptionAm", "icon", "aliases", "parentId", "sortOrder", "isActive"] as const;

export default function AdminCategoriesPage() {
  const queryClient = useQueryClient();
  const categories = useQuery({ queryKey: ["admin", "categories"], queryFn: () => api<Category[]>("/admin/categories") });
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(categorySchema) });
  const e = form.formState.errors;
  const refresh = () => { queryClient.invalidateQueries({ queryKey: ["admin", "categories"] }); queryClient.invalidateQueries({ queryKey: ["categories"] }); };

  const open = (c: Category | "new") => {
    setEditing(c);
    form.reset(c === "new"
      ? { nameEn: "", nameAm: "", aliases: "", sortOrder: 0, isActive: true, parentId: "" }
      : { nameEn: c.nameEn, nameAm: c.nameAm, slug: c.slug, descriptionEn: c.descriptionEn ?? "", descriptionAm: c.descriptionAm ?? "", icon: c.icon ?? "", aliases: c.aliases.join(", "), parentId: c.parentId ?? "", sortOrder: c.sortOrder, isActive: c.isActive });
  };
  const save = form.handleSubmit(async (values) => {
    const body = { ...values, parentId: values.parentId || null };
    try {
      if (editing === "new") await api("/admin/categories", { body });
      else if (editing) await api(`/admin/categories/${editing.id}`, { method: "PATCH", body });
      toast.success("Category saved");
      setEditing(null);
      refresh();
    } catch (err) {
      applyApiErrors(err, form.setError, FIELDS);
    }
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/admin/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Category deleted"); refresh(); },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const all = categories.data ?? [];
  const nameOf = (id: string | null) => all.find((c) => c.id === id)?.nameEn ?? "—";

  return (
    <>
      <PageHeader title="Categories" description="Aliases feed the search engine — add Amharic and Latin spellings (e.g. “chama, ጫማ”)." action={<Button size="sm" onClick={() => open("new")}><Plus className="h-4 w-4" aria-hidden />New category</Button>} />
      <Card>
        {categories.isLoading ? <TableSkeleton /> : categories.isError ? <ErrorState error={categories.error} onRetry={() => categories.refetch()} className="m-4" /> : (
          <Table>
            <thead><tr><Th>Name</Th><Th>Slug</Th><Th>Parent</Th><Th>Aliases</Th><Th>Products</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
            <tbody>
              {all.map((c) => (
                <tr key={c.id}>
                  <Td><p className="font-medium">{c.nameEn}</p><p className="text-xs text-muted" lang="am">{c.nameAm}</p></Td>
                  <Td className="font-mono text-xs">{c.slug}</Td>
                  <Td>{nameOf(c.parentId)}</Td>
                  <Td className="max-w-[220px] truncate text-xs text-muted" title={c.aliases.join(", ")}>{c.aliases.join(", ") || "—"}</Td>
                  <Td>{c.productCount}</Td>
                  <Td><StatusBadge status={c.isActive ? "ACTIVE" : "ARCHIVED"} /></Td>
                  <Td className="text-right whitespace-nowrap">
                    <Button size="sm" variant="ghost" onClick={() => open(c)}>Edit</Button>
                    <Button size="sm" variant="ghost" className="text-destructive" disabled={c.productCount > 0} title={c.productCount > 0 ? "Move or archive its products first" : undefined} onClick={() => remove.mutate(c.id)}>Delete</Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New category" : "Edit category"} className="max-w-2xl">
        <form onSubmit={save} noValidate className="grid gap-3 sm:grid-cols-2">
          <Field label="English name" error={e.nameEn?.message}>{(p) => <Input {...p} {...form.register("nameEn")} />}</Field>
          <Field label="Amharic name" error={e.nameAm?.message}>{(p) => <Input {...p} lang="am" {...form.register("nameAm")} />}</Field>
          <Field label="Slug" optional hint="Generated from the English name if empty" error={e.slug?.message}>{(p) => <Input {...p} {...form.register("slug")} />}</Field>
          <Field label="Parent" optional error={e.parentId?.message}>
            {(p) => (
              <Select {...p} {...form.register("parentId")}>
                <option value="">None (top level)</option>
                {all.filter((c) => editing === "new" || c.id !== editing?.id).map((c) => <option key={c.id} value={c.id}>{c.nameEn}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Aliases" optional className="sm:col-span-2" hint="Comma-separated" error={e.aliases?.message as string | undefined}>{(p) => <Input {...p} {...form.register("aliases")} />}</Field>
          <Field label="Description (English)" optional error={e.descriptionEn?.message}>{(p) => <Input {...p} {...form.register("descriptionEn")} />}</Field>
          <Field label="Description (Amharic)" optional error={e.descriptionAm?.message}>{(p) => <Input {...p} lang="am" {...form.register("descriptionAm")} />}</Field>
          <Field label="Sort order" error={e.sortOrder?.message}>{(p) => <Input {...p} type="number" min={0} {...form.register("sortOrder")} />}</Field>
          <div className="flex items-end pb-2"><Checkbox label="Active (visible to buyers)" {...form.register("isActive")} /></div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
            <Button type="submit" loading={form.formState.isSubmitting}>Save</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
