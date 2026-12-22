"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { addressSchema, changePasswordSchema, updateProfileSchema } from "@mnalesh/validators";
import { BadgeCheck, MapPin, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { api, authApi, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { applyApiErrors } from "@/lib/forms";
import { useI18n } from "@/lib/i18n";
import type { Address, User } from "@/lib/types";
import { formatDate, initials } from "@/lib/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardBody, CardHeader } from "../ui/card";
import { Dialog } from "../ui/dialog";
import { Checkbox, Field, Input, Select } from "../ui/input";

type ProfileValues = z.input<typeof updateProfileSchema>;
type PasswordValues = z.input<typeof changePasswordSchema>;
type AddressValues = z.input<typeof addressSchema>;

export function ProfileView() {
  const { t, lang, setLang } = useI18n();
  const { user, reload, applySession, logout } = useAuth();
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");

  const profile = useForm<ProfileValues>({
    resolver: zodResolver(updateProfileSchema),
    values: { name: user?.name ?? "", phone: user?.phone ?? "", telegramUsername: user?.telegramUsername ?? "", preferredLanguage: user?.preferredLanguage ?? lang },
  });
  const password = useForm<PasswordValues>({ resolver: zodResolver(changePasswordSchema) });

  const saveProfile = profile.handleSubmit(async (values) => {
    try {
      const updated = await api<User>("/users/me", { method: "PATCH", body: { ...values, phone: values.phone ?? "", telegramUsername: values.telegramUsername ?? "" } });
      await reload();
      if (updated.preferredLanguage) setLang(updated.preferredLanguage);
      toast.success(t("profile.saved"));
    } catch (err) {
      applyApiErrors(err, profile.setError, ["name", "phone", "telegramUsername", "preferredLanguage"]);
    }
  });

  const savePassword = password.handleSubmit(async (values) => {
    try {
      const session = await authApi.changePassword(values.currentPassword, values.newPassword);
      applySession(session);
      password.reset({ currentPassword: "", newPassword: "" });
      toast.success(t("profile.passwordChanged"));
    } catch (err) {
      applyApiErrors(err, password.setError, ["currentPassword", "newPassword"]);
    }
  });

  const deleteAccount = useMutation({
    mutationFn: () => api("/users/me", { method: "DELETE", body: { password: deletePassword } }),
    onSuccess: async () => {
      await logout();
      router.replace("/");
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (!user) return null;
  const e = profile.formState.errors;
  const pe = password.formState.errors;

  return (
    <div className="container-page max-w-4xl py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("profile.title")}</h1>
        <p className="mt-1 text-muted">{t("profile.subtitle")}</p>
      </div>

      <Card className="mb-6 flex flex-col items-center gap-4 p-6 sm:flex-row">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-primary text-2xl font-bold text-white">{initials(user.name)}</span>
        <div className="text-center sm:text-left">
          <h2 className="text-xl font-semibold">{user.name}</h2>
          <p className="text-sm text-muted">{user.email}</p>
          <p className="mt-1 text-xs text-subtle">{t("profile.memberSince")} {formatDate(user.createdAt, lang)}</p>
        </div>
        <div className="flex gap-2 sm:ml-auto">
          {user.status === "ACTIVE" && <Badge tone="success"><BadgeCheck className="h-3.5 w-3.5" aria-hidden />{t("profile.verified")}</Badge>}
          <Badge tone="primary">{user.role}</Badge>
        </div>
      </Card>

      <Card className="mb-6">
        <CardHeader title={t("profile.title")} description={t("profile.subtitle")} />
        <CardBody>
          <form onSubmit={saveProfile} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label={t("profile.fullName")} error={e.name?.message}>{(p) => <Input {...p} autoComplete="name" {...profile.register("name")} />}</Field>
            <Field label={t("profile.email")} hint="Contact support to change your email.">{(p) => <Input {...p} value={user.email} disabled readOnly />}</Field>
            <Field label={t("profile.phone")} error={e.phone?.message} hint="09XXXXXXXX">{(p) => <Input {...p} type="tel" inputMode="tel" {...profile.register("phone")} />}</Field>
            <Field label={t("profile.telegram")} error={e.telegramUsername?.message} hint="@username">{(p) => <Input {...p} {...profile.register("telegramUsername")} />}</Field>
            <Field label={t("profile.language")} error={e.preferredLanguage?.message}>
              {(p) => (
                <Select {...p} {...profile.register("preferredLanguage")}>
                  <option value="EN">English</option>
                  <option value="AM">አማርኛ</option>
                </Select>
              )}
            </Field>
            <div className="flex items-end justify-end sm:col-span-2">
              <Button type="submit" loading={profile.formState.isSubmitting}>{t("profile.save")}</Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <AddressBook />

      <Card className="mb-6">
        <CardHeader title={t("profile.changePassword")} />
        <CardBody>
          <form onSubmit={savePassword} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label={t("profile.currentPassword")} error={pe.currentPassword?.message}>{(p) => <Input {...p} type="password" autoComplete="current-password" {...password.register("currentPassword")} />}</Field>
            <Field label={t("profile.newPassword")} error={pe.newPassword?.message} hint={t("auth.passwordHint")}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...password.register("newPassword")} />}</Field>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" variant="secondary" loading={password.formState.isSubmitting}>{t("profile.updatePassword")}</Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader title={<span className="text-destructive">{t("profile.danger")}</span>} description={t("profile.dangerText")} />
        <CardBody className="flex justify-end">
          <Button variant="destructive" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4" aria-hidden />{t("profile.delete")}</Button>
        </CardBody>
      </Card>

      <Dialog open={deleteOpen} onClose={() => setDeleteOpen(false)} title={t("profile.delete")} description={t("profile.deleteConfirm")}>
        <Field label={t("auth.password")}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={deletePassword} onChange={(ev) => setDeletePassword(ev.target.value)} />}</Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteOpen(false)}>{t("common.cancel")}</Button>
          <Button variant="destructive" disabled={!deletePassword} loading={deleteAccount.isPending} onClick={() => deleteAccount.mutate()}>{t("profile.delete")}</Button>
        </div>
      </Dialog>
    </div>
  );
}

const ADDRESS_FIELDS = ["label", "fullName", "phone", "city", "subCity", "line1", "notes"] as const;

function AddressBook() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => api<Address[]>("/users/me/addresses") });
  const [editing, setEditing] = useState<Address | "new" | null>(null);
  const form = useForm<AddressValues>({ resolver: zodResolver(addressSchema) });

  const open = (a: Address | "new") => {
    setEditing(a);
    form.reset(a === "new" ? { city: "Addis Ababa", isDefault: !addresses.data?.length } : { ...a, label: a.label ?? "", subCity: a.subCity ?? "", notes: a.notes ?? "" });
  };
  const save = form.handleSubmit(async (values) => {
    try {
      if (editing === "new") await api("/users/me/addresses", { body: values });
      else if (editing) await api(`/users/me/addresses/${editing.id}`, { method: "PATCH", body: values });
      await queryClient.invalidateQueries({ queryKey: ["addresses"] });
      setEditing(null);
    } catch (err) {
      applyApiErrors(err, form.setError, ADDRESS_FIELDS);
    }
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/users/me/addresses/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["addresses"] }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const e = form.formState.errors;

  return (
    <Card className="mb-6">
      <CardHeader title={t("profile.addresses")} action={<Button size="sm" variant="outline" onClick={() => open("new")}>{t("profile.addAddress")}</Button>} />
      <CardBody>
        {addresses.isLoading ? (
          <p className="text-sm text-muted">{t("common.loading")}</p>
        ) : !addresses.data?.length ? (
          <p className="text-sm text-muted">—</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {addresses.data.map((a) => (
              <li key={a.id} className="rounded-md border border-border p-4 text-sm">
                <div className="flex items-center gap-2 font-semibold"><MapPin className="h-4 w-4 text-primary" aria-hidden />{a.label ?? a.fullName}{a.isDefault && <Badge tone="primary">{t("common.default")}</Badge>}</div>
                <p className="mt-1 text-muted">{a.fullName} · {a.phone}</p>
                <p className="text-muted">{[a.line1, a.subCity, a.city].filter(Boolean).join(", ")}</p>
                <div className="mt-3 flex gap-3">
                  <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={() => open(a)}>{t("common.edit")}</button>
                  <button type="button" className="text-xs font-semibold text-destructive hover:underline" onClick={() => remove.mutate(a.id)}>{t("common.delete")}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? t("profile.addAddress") : t("common.edit")}>
        <form onSubmit={save} noValidate className="grid gap-3 sm:grid-cols-2">
          <Field label="Label" optional optionalLabel={t("common.optional")} error={e.label?.message}>{(p) => <Input {...p} placeholder="Home, Office…" {...form.register("label")} />}</Field>
          <Field label={t("checkout.fullName")} error={e.fullName?.message}>{(p) => <Input {...p} {...form.register("fullName")} />}</Field>
          <Field label={t("checkout.phone")} error={e.phone?.message}>{(p) => <Input {...p} type="tel" {...form.register("phone")} />}</Field>
          <Field label={t("checkout.city")} error={e.city?.message}>{(p) => <Input {...p} {...form.register("city")} />}</Field>
          <Field label={t("checkout.subCity")} optional optionalLabel={t("common.optional")} error={e.subCity?.message}>{(p) => <Input {...p} {...form.register("subCity")} />}</Field>
          <Field label={t("checkout.line1")} error={e.line1?.message}>{(p) => <Input {...p} {...form.register("line1")} />}</Field>
          <Field label={t("checkout.notes")} optional optionalLabel={t("common.optional")} className="sm:col-span-2" error={e.notes?.message}>{(p) => <Input {...p} {...form.register("notes")} />}</Field>
          <Checkbox label={t("common.default")} {...form.register("isDefault")} className="sm:col-span-2" />
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
            <Button type="submit" loading={form.formState.isSubmitting}>{t("common.save")}</Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}
