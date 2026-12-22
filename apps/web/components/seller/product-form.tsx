"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowDown, ArrowUp, ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/lib/api";
import { applyApiErrors } from "@/lib/forms";
import type { SellerProductDetail } from "@/lib/seller-types";
import type { Category } from "@/lib/types";
import { Button } from "../ui/button";
import { Card, CardBody, CardHeader } from "../ui/card";
import { Field, Input, Select, Textarea } from "../ui/input";

const MAX_IMAGES = 8;
const ACCEPT = "image/jpeg,image/png,image/webp";

// Client-side mirror of createProductSchema; the API re-validates everything.
const schema = z
  .object({
    name: z.string().trim().min(2, "Product name must be at least 2 characters").max(120),
    nameAm: z.string().trim().max(120).optional(),
    description: z.string().trim().min(10, "Description must be at least 10 characters").max(5000),
    descriptionAm: z.string().trim().max(5000).optional(),
    categoryId: z.string().min(1, "Choose a category"),
    price: z.string().refine((v) => Number(v) >= 1, "Price must be at least 1 ETB"),
    compareAtPrice: z.string().optional(),
    stock: z.string().refine((v) => Number.isInteger(Number(v)) && Number(v) >= 0, "Enter a whole number"),
    sku: z.string().trim().max(64).optional(),
    status: z.enum(["ACTIVE", "DRAFT", "ARCHIVED"]),
    keywords: z.string().optional(),
    searchAliases: z.string().optional(),
  })
  .refine((v) => !v.compareAtPrice || Number(v.compareAtPrice) === 0 || Number(v.compareAtPrice) > Number(v.price), {
    message: "Compare-at price must be higher than the price",
    path: ["compareAtPrice"],
  });
type Values = z.infer<typeof schema>;
const FIELDS = ["name", "nameAm", "description", "descriptionAm", "categoryId", "price", "compareAtPrice", "stock", "sku", "status", "keywords", "searchAliases"] as const;

type ImageItem = { kind: "existing"; id: string; url: string } | { kind: "new"; file: File; url: string };

export function ProductForm({ product }: { product?: SellerProductDetail }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => api<Category[]>("/categories", { auth: false }) });
  const [images, setImages] = useState<ImageItem[]>(() => (product?.images ?? []).map((i) => ({ kind: "existing", id: i.id, url: i.url })));

  const defaults = useMemo<Values>(
    () => ({
      name: product?.name ?? "",
      nameAm: product?.nameAm ?? "",
      description: product?.description ?? "",
      descriptionAm: product?.descriptionAm ?? "",
      categoryId: product?.categoryId ?? "",
      price: product ? String(product.priceCents / 100) : "",
      compareAtPrice: product?.compareAtPriceCents ? String(product.compareAtPriceCents / 100) : "",
      stock: String(product?.stock ?? 1),
      sku: product?.sku ?? "",
      status: product?.status ?? "ACTIVE",
      keywords: product?.keywords.join(", ") ?? "",
      searchAliases: product?.searchAliases.join(", ") ?? "",
    }),
    [product],
  );
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: defaults });
  const e = form.formState.errors;

  // Release preview object URLs.
  useEffect(() => () => images.forEach((i) => i.kind === "new" && URL.revokeObjectURL(i.url)), [images]);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const room = MAX_IMAGES - images.length;
    const picked = Array.from(files).filter((f) => ACCEPT.split(",").includes(f.type));
    if (picked.length < files.length) toast.error("Only JPEG, PNG or WebP images are allowed");
    if (picked.length > room) toast.error(`At most ${MAX_IMAGES} images per product`);
    setImages((cur) => [...cur, ...picked.slice(0, room).map((file) => ({ kind: "new" as const, file, url: URL.createObjectURL(file) }))]);
  };
  const move = (i: number, dir: -1 | 1) =>
    setImages((cur) => {
      const next = [...cur];
      const j = i + dir;
      if (j < 0 || j >= next.length) return cur;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  const submit = form.handleSubmit(async (values) => {
    const data = new FormData();
    for (const [k, v] of Object.entries(values)) {
      if (k === "stock" && product) continue; // stock changes go through the locked stock endpoint
      if (v !== undefined && v !== "") data.append(k, String(v));
    }
    // Existing images keep their order; new uploads are appended after them by the API.
    const existing = images.filter((i): i is Extract<ImageItem, { kind: "existing" }> => i.kind === "existing");
    if (product) data.append("keepImageIds", JSON.stringify(existing.map((i) => i.id)));
    for (const img of images) if (img.kind === "new") data.append("images", img.file);
    try {
      const saved = await api<{ id: string }>(product ? `/seller/products/${product.id}` : "/seller/products", { method: product ? "PATCH" : "POST", body: data });
      await queryClient.invalidateQueries({ queryKey: ["seller"] });
      toast.success(product ? "Product updated" : "Product created");
      router.push(product ? `/seller/products/${saved.id}` : "/seller/products");
      if (product) router.refresh();
    } catch (err) {
      applyApiErrors(err, form.setError, FIELDS);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="grid items-start gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <Card>
          <CardHeader title="Details" description="Amharic fields are optional but help buyers who search in ፊደል." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Name (English)" error={e.name?.message}>{(p) => <Input {...p} {...form.register("name")} />}</Field>
            <Field label="Name (Amharic)" optional error={e.nameAm?.message}>{(p) => <Input {...p} lang="am" {...form.register("nameAm")} />}</Field>
            <Field label="Description (English)" className="sm:col-span-2" error={e.description?.message}>{(p) => <Textarea {...p} rows={5} {...form.register("description")} />}</Field>
            <Field label="Description (Amharic)" optional className="sm:col-span-2" error={e.descriptionAm?.message}>{(p) => <Textarea {...p} lang="am" rows={4} {...form.register("descriptionAm")} />}</Field>
            <Field label="Category" error={e.categoryId?.message}>
              {(p) => (
                <Select {...p} {...form.register("categoryId")}>
                  <option value="">Choose…</option>
                  {(categories.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.nameEn} · {c.nameAm}</option>)}
                </Select>
              )}
            </Field>
            <Field label="SKU" optional error={e.sku?.message}>{(p) => <Input {...p} {...form.register("sku")} />}</Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Images" description={`Up to ${MAX_IMAGES} JPEG, PNG or WebP photos. The first image is the cover.`} />
          <CardBody>
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {images.map((img, i) => (
                <li key={img.kind === "existing" ? img.id : img.url} className="group relative aspect-square overflow-hidden rounded-md border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local previews and storage URLs */}
                  <img src={img.url} alt={`Image ${i + 1}`} className="h-full w-full object-cover" />
                  {i === 0 && <span className="absolute top-1 left-1 rounded-sm bg-primary px-1.5 text-[10px] font-bold text-white">Cover</span>}
                  <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                    <span className="flex gap-1">
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move image ${i + 1} earlier`} className="rounded-sm bg-surface/90 p-1 disabled:opacity-30"><ArrowUp className="h-3 w-3 -rotate-90" aria-hidden /></button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === images.length - 1} aria-label={`Move image ${i + 1} later`} className="rounded-sm bg-surface/90 p-1 disabled:opacity-30"><ArrowDown className="h-3 w-3 -rotate-90" aria-hidden /></button>
                    </span>
                    <button type="button" onClick={() => setImages((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove image ${i + 1}`} className="rounded-sm bg-surface/90 p-1 text-destructive"><X className="h-3 w-3" aria-hidden /></button>
                  </div>
                </li>
              ))}
              {images.length < MAX_IMAGES && (
                <li>
                  <button type="button" onClick={() => fileInput.current?.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-border-strong text-sm text-muted hover:border-primary hover:text-primary">
                    <ImagePlus className="h-6 w-6" aria-hidden />Add photos
                  </button>
                </li>
              )}
            </ul>
            <input ref={fileInput} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-label="Upload product images" onChange={(ev) => { addFiles(ev.target.files); ev.target.value = ""; }} />
            {product && images.some((i) => i.kind === "new") && images.some((i) => i.kind === "existing") && (
              <p className="mt-2 text-xs text-muted">New photos are added after your existing ones.</p>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Search" description="Comma-separated. Add local names, Latin spellings and common misspellings, e.g. “chama, shoe, ጫማ”." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Keywords" optional error={e.keywords?.message}>{(p) => <Input {...p} {...form.register("keywords")} />}</Field>
            <Field label="Search aliases" optional error={e.searchAliases?.message}>{(p) => <Input {...p} {...form.register("searchAliases")} />}</Field>
          </CardBody>
        </Card>
      </div>
      <div className="space-y-6 xl:sticky xl:top-20">
        <Card>
          <CardHeader title="Pricing & stock" />
          <CardBody className="space-y-4">
            <Field label="Price (ETB)" error={e.price?.message}>{(p) => <Input {...p} type="number" min={1} step="0.01" inputMode="decimal" {...form.register("price")} />}</Field>
            <Field label="Compare-at price (ETB)" optional hint="Shown struck through to indicate a discount." error={e.compareAtPrice?.message}>{(p) => <Input {...p} type="number" min={0} step="0.01" inputMode="decimal" {...form.register("compareAtPrice")} />}</Field>
            {product ? (
              <p className="text-sm text-muted">Stock: <strong className="text-foreground">{product.stock}</strong> — adjust it in the stock panel below.</p>
            ) : (
              <Field label="Stock" error={e.stock?.message}>{(p) => <Input {...p} type="number" min={0} step={1} inputMode="numeric" {...form.register("stock")} />}</Field>
            )}
            <Field label="Status" error={e.status?.message} hint="Drafts are hidden from buyers.">
              {(p) => (
                <Select {...p} {...form.register("status")}>
                  <option value="ACTIVE">Active — visible in store</option>
                  <option value="DRAFT">Draft — hidden</option>
                  <option value="ARCHIVED">Archived — hidden</option>
                </Select>
              )}
            </Field>
          </CardBody>
        </Card>
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="flex-1" onClick={() => router.back()}>Cancel</Button>
          <Button type="submit" className="flex-1" loading={form.formState.isSubmitting}>{product ? "Save changes" : "Create product"}</Button>
        </div>
      </div>
    </form>
  );
}
