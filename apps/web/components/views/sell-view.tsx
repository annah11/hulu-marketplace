"use client";

import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { sellerApplicationSchema } from "@mnalesh/validators";
import { BadgeCheck, Clock, CreditCard, Package, Store, XCircle } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { applyApiErrors } from "@/lib/forms";
import { useI18n } from "@/lib/i18n";
import type { SellerProfile } from "@/lib/types";
import { Button, buttonClasses } from "../ui/button";
import { Card, CardBody, CardHeader } from "../ui/card";
import { Field, Input, Textarea } from "../ui/input";
import { Spinner } from "../ui/states";

type Values = z.input<typeof sellerApplicationSchema>;
const FIELDS = ["shopName", "description", "phone", "city", "address", "tinNumber", "telegramChannel", "bankName", "bankAccountName", "bankAccountNumber"] as const;

export function SellView() {
  const { t } = useI18n();
  const { user, loading, reload } = useAuth();
  const queryClient = useQueryClient();
  const profile = useQuery({ queryKey: ["seller", "me"], queryFn: () => api<SellerProfile | null>("/seller/me"), enabled: !!user });
  const form = useForm<Values>({ resolver: zodResolver(sellerApplicationSchema), defaultValues: { city: "Addis Ababa", phone: user?.phone ?? "" } });
  const e = form.formState.errors;

  const submit = form.handleSubmit(async (values) => {
    try {
      const created = await api<SellerProfile>("/seller/apply", { body: values });
      queryClient.setQueryData(["seller", "me"], created);
      await reload();
      toast.success("Application submitted");
    } catch (err) {
      applyApiErrors(err, form.setError, FIELDS);
    }
  });

  const hero = (
    <section className="mb-8 rounded-2xl bg-secondary p-8 text-white sm:p-10">
      <h1 className="text-3xl font-bold">{t("home.sellTitle")}</h1>
      <p className="mt-2 max-w-2xl text-white/75">{t("home.sellText")}</p>
      <ul className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { icon: Store, text: "Your own shop page with ratings" },
          { icon: Package, text: "Products, stock and orders in one dashboard" },
          { icon: CreditCard, text: "Buyers pay through Chapa — verified by our server" },
        ].map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-center gap-2 text-sm"><Icon className="h-5 w-5 text-accent" aria-hidden />{text}</li>
        ))}
      </ul>
    </section>
  );

  if (loading || (user && profile.isLoading)) return <Spinner />;

  if (!user) {
    return (
      <div className="container-page py-8">
        {hero}
        <Card className="p-6 text-center">
          <p className="text-muted">Create an account or sign in, then fill in your shop details. An admin reviews every application.</p>
          <div className="mt-4 flex justify-center gap-3">
            <Link href="/register?next=/sell" className={buttonClasses("primary")}>{t("nav.signUp")}</Link>
            <Link href="/login?next=/sell" className={buttonClasses("outline")}>{t("nav.signIn")}</Link>
          </div>
        </Card>
      </div>
    );
  }

  const existing = profile.data;
  if (existing && existing.status !== "REJECTED") {
    const view = {
      PENDING: { icon: <Clock className="h-10 w-10 text-warning" aria-hidden />, title: "Your application is under review", text: "We’ll approve your shop after checking your details. You can come back to this page any time." },
      APPROVED: { icon: <BadgeCheck className="h-10 w-10 text-success" aria-hidden />, title: "Your shop is approved", text: "Add products and manage orders from your seller dashboard." },
      SUSPENDED: { icon: <XCircle className="h-10 w-10 text-destructive" aria-hidden />, title: "Your shop is suspended", text: existing.reviewNote ?? "Contact support for details." },
    }[existing.status];
    return (
      <div className="container-page py-8">
        {hero}
        <Card className="flex flex-col items-center p-8 text-center">
          {view.icon}
          <h2 className="mt-3 text-xl font-semibold">{view.title}</h2>
          <p className="mt-1 max-w-lg text-muted">{view.text}</p>
          <p className="mt-2 text-sm font-medium">{existing.shopName}</p>
          {existing.status === "APPROVED" && <Link href="/seller" className={buttonClasses("primary", "md", "mt-5")}>{t("nav.sellerDashboard")}</Link>}
        </Card>
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      {hero}
      {existing?.status === "REJECTED" && (
        <p className="mb-4 rounded-md border border-destructive/20 bg-destructive-light px-4 py-3 text-sm text-destructive">
          Your previous application was not approved{existing.reviewNote ? `: ${existing.reviewNote}` : "."} You can update your details and apply again.
        </p>
      )}
      <Card>
        <CardHeader title="Shop application" description="Fields marked optional can be added later." />
        <CardBody>
          <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
            <Field label="Shop name" error={e.shopName?.message}>{(p) => <Input {...p} {...form.register("shopName")} />}</Field>
            <Field label="Business phone" error={e.phone?.message} hint="09XXXXXXXX">{(p) => <Input {...p} type="tel" {...form.register("phone")} />}</Field>
            <Field label="City" error={e.city?.message}>{(p) => <Input {...p} {...form.register("city")} />}</Field>
            <Field label="Address" optional error={e.address?.message}>{(p) => <Input {...p} {...form.register("address")} />}</Field>
            <Field label="About your shop" optional className="sm:col-span-2" error={e.description?.message}>{(p) => <Textarea {...p} rows={3} {...form.register("description")} />}</Field>
            <Field label="TIN number" optional error={e.tinNumber?.message} hint="10 digits">{(p) => <Input {...p} inputMode="numeric" {...form.register("tinNumber")} />}</Field>
            <Field label="Telegram channel" optional error={e.telegramChannel?.message}>{(p) => <Input {...p} {...form.register("telegramChannel")} />}</Field>
            <Field label="Bank name" optional error={e.bankName?.message}>{(p) => <Input {...p} {...form.register("bankName")} />}</Field>
            <Field label="Account holder name" optional error={e.bankAccountName?.message}>{(p) => <Input {...p} {...form.register("bankAccountName")} />}</Field>
            <Field label="Account number" optional error={e.bankAccountNumber?.message}>{(p) => <Input {...p} inputMode="numeric" {...form.register("bankAccountNumber")} />}</Field>
            <div className="flex items-end justify-end sm:col-span-2">
              <Button type="submit" size="lg" loading={form.formState.isSubmitting}>Submit application</Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
