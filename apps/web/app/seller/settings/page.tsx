"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { updateSellerProfileSchema } from "@mnalesh/validators";
import { toast } from "sonner";
import type { z } from "zod";
import { api } from "@/lib/api";
import { applyApiErrors } from "@/lib/forms";
import type { SellerProfile } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/states";
import { useSellerProfile } from "@/components/seller/seller-shell";

type Values = z.input<typeof updateSellerProfileSchema>;
const FIELDS = ["shopName", "description", "phone", "city", "address", "tinNumber", "telegramChannel", "bankName", "bankAccountName", "bankAccountNumber"] as const;

export default function SellerSettingsPage() {
  const profile = useSellerProfile();
  const queryClient = useQueryClient();
  const p = profile.data;
  const form = useForm<Values>({
    resolver: zodResolver(updateSellerProfileSchema),
    values: p ? Object.fromEntries(FIELDS.map((f) => [f, p[f] ?? ""])) as Values : undefined,
  });
  const e = form.formState.errors;
  const save = form.handleSubmit(async (values) => {
    try {
      const updated = await api<SellerProfile>("/seller/me", { method: "PATCH", body: values });
      queryClient.setQueryData(["seller", "me"], updated);
      toast.success("Shop settings saved");
    } catch (err) {
      applyApiErrors(err, form.setError, FIELDS);
    }
  });
  if (!p) return <Spinner />;
  return (
    <>
      <PageHeader title="Shop settings" description={`Public shop URL: /shops/${p.slug}`} />
      <form onSubmit={save} noValidate className="space-y-6">
        <Card>
          <CardHeader title="Shop profile" description="Shown to buyers on your shop page." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Shop name" error={e.shopName?.message}>{(f) => <Input {...f} {...form.register("shopName")} />}</Field>
            <Field label="City" error={e.city?.message}>{(f) => <Input {...f} {...form.register("city")} />}</Field>
            <Field label="Description" optional className="sm:col-span-2" error={e.description?.message}>{(f) => <Textarea {...f} rows={4} {...form.register("description")} />}</Field>
            <Field label="Business phone" error={e.phone?.message}>{(f) => <Input {...f} type="tel" {...form.register("phone")} />}</Field>
            <Field label="Address" optional error={e.address?.message}>{(f) => <Input {...f} {...form.register("address")} />}</Field>
            <Field label="Telegram channel" optional error={e.telegramChannel?.message}>{(f) => <Input {...f} {...form.register("telegramChannel")} />}</Field>
            <Field label="TIN number" optional error={e.tinNumber?.message}>{(f) => <Input {...f} inputMode="numeric" {...form.register("tinNumber")} />}</Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Payout details" description="Private — used by the Mnalesh team to pay you. Never shown to buyers." />
          <CardBody className="grid gap-4 sm:grid-cols-3">
            <Field label="Bank name" optional error={e.bankName?.message}>{(f) => <Input {...f} {...form.register("bankName")} />}</Field>
            <Field label="Account holder" optional error={e.bankAccountName?.message}>{(f) => <Input {...f} {...form.register("bankAccountName")} />}</Field>
            <Field label="Account number" optional error={e.bankAccountNumber?.message}>{(f) => <Input {...f} inputMode="numeric" {...form.register("bankAccountNumber")} />}</Field>
          </CardBody>
        </Card>
        <div className="flex justify-end"><Button type="submit" loading={form.formState.isSubmitting}>Save settings</Button></div>
      </form>
    </>
  );
}
