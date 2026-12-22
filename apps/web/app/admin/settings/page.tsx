"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import type { PublicSettings } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, PageHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/states";

export default function AdminSettingsPage() {
  const queryClient = useQueryClient();
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: () => api<PublicSettings>("/admin/settings") });
  const [draft, setDraft] = useState({ deliveryFee: "", freeDeliveryThreshold: "", announcementEn: "", announcementAm: "", supportEmail: "", supportPhone: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const s = settings.data;
    if (s) setDraft({ deliveryFee: String(s.deliveryFeeCents / 100), freeDeliveryThreshold: String(s.freeDeliveryThresholdCents / 100), announcementEn: s.announcementEn ?? "", announcementAm: s.announcementAm ?? "", supportEmail: s.supportEmail ?? "", supportPhone: s.supportPhone ?? "" });
  }, [settings.data]);

  const set = (k: keyof typeof draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      const body = Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== ""));
      await api("/admin/settings", { method: "PUT", body: { announcementEn: "", announcementAm: "", ...body } });
      toast.success("Settings saved");
      queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
      queryClient.invalidateQueries({ queryKey: ["settings", "public"] });
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (settings.isLoading) return <Skeleton className="h-96" />;
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => settings.refetch()} />;
  return (
    <>
      <PageHeader title="Platform settings" description="Delivery pricing is applied by the API at checkout; changes affect new orders only." />
      <form onSubmit={save} noValidate className="space-y-6">
        <Card>
          <CardHeader title="Delivery" />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Delivery fee (ETB)" error={errors.deliveryFee}>{(p) => <Input {...p} type="number" min={0} step="0.01" value={draft.deliveryFee} onChange={set("deliveryFee")} />}</Field>
            <Field label="Free delivery from (ETB)" hint="0 disables free delivery" error={errors.freeDeliveryThreshold}>{(p) => <Input {...p} type="number" min={0} step="0.01" value={draft.freeDeliveryThreshold} onChange={set("freeDeliveryThreshold")} />}</Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Announcement bar" description="Shown above the store header. Leave empty to hide." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="English" error={errors.announcementEn}>{(p) => <Input {...p} maxLength={160} value={draft.announcementEn} onChange={set("announcementEn")} />}</Field>
            <Field label="Amharic" error={errors.announcementAm}>{(p) => <Input {...p} lang="am" maxLength={160} value={draft.announcementAm} onChange={set("announcementAm")} />}</Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Support contact" description="Shown in the footer and help centre." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <Field label="Support email" optional error={errors.supportEmail}>{(p) => <Input {...p} type="email" value={draft.supportEmail} onChange={set("supportEmail")} />}</Field>
            <Field label="Support phone" optional error={errors.supportPhone}>{(p) => <Input {...p} type="tel" value={draft.supportPhone} onChange={set("supportPhone")} />}</Field>
          </CardBody>
        </Card>
        <div className="flex justify-end"><Button type="submit" loading={saving}>Save settings</Button></div>
      </form>
    </>
  );
}
