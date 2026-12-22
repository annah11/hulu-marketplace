"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { addressSchema } from "@mnalesh/validators";
import { Lock, MapPin, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useCart } from "@/lib/cart";
import { applyApiErrors } from "@/lib/forms";
import { useI18n } from "@/lib/i18n";
import { startPayment } from "@/lib/payments";
import type { Address, Order } from "@/lib/types";
import { cn, localized, money } from "@/lib/utils";
import { Button, buttonClasses } from "../ui/button";
import { Card, PageHeader } from "../ui/card";
import { Checkbox, Field, Input, Textarea } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { EmptyState } from "../ui/states";
import { OrderSummary } from "./cart-view";

const shippingSchema = addressSchema.omit({ label: true, isDefault: true });
const formSchema = shippingSchema.extend({ buyerNote: z.string().max(500).optional(), saveAddress: z.boolean().optional() });
type FormValues = z.input<typeof formSchema>;
const FIELDS = ["fullName", "phone", "city", "subCity", "line1", "notes", "buyerNote"] as const;

export function CheckoutView() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const { cart, loading } = useCart();
  const router = useRouter();
  const queryClient = useQueryClient();
  const addresses = useQuery({ queryKey: ["addresses"], queryFn: () => api<Address[]>("/users/me/addresses") });
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [stage, setStage] = useState<"idle" | "ordering" | "redirecting">("idle");

  useEffect(() => {
    if (selected !== null || !addresses.data) return;
    const preferred = addresses.data.find((a) => a.isDefault) ?? addresses.data[0];
    setSelected(preferred ? preferred.id : "new");
  }, [addresses.data, selected]);

  const { register, handleSubmit, setError, formState, getValues } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { fullName: user?.name ?? "", phone: user?.phone ?? "", city: "Addis Ababa", saveAddress: true },
  });

  const placeOrder = async (body: Record<string, unknown>) => {
    setStage("ordering");
    let order: Order;
    try {
      order = await api<Order>("/orders/checkout", { body });
    } catch (err) {
      setStage("idle");
      applyApiErrors(err, setError, FIELDS);
      queryClient.invalidateQueries({ queryKey: ["cart"] });
      return;
    }
    queryClient.setQueryData(["cart"], undefined);
    queryClient.invalidateQueries({ queryKey: ["cart"] });
    queryClient.invalidateQueries({ queryKey: ["orders"] });
    try {
      setStage("redirecting");
      const init = await startPayment(order.id);
      if (init.alreadyPaid || !init.payment?.checkoutUrl) router.push(`/orders/${order.id}`);
    } catch (err) {
      // The order exists and holds the stock until it expires; the buyer can retry from the order page.
      toast.error(errorMessage(err));
      router.push(`/orders/${order.id}`);
    }
  };

  const submitNew = handleSubmit(async ({ buyerNote, saveAddress, ...shipping }) => {
    await placeOrder({ shipping, saveAddress: !!saveAddress, buyerNote: buyerNote || undefined });
  });

  const submit = (e: React.FormEvent) => {
    if (selected && selected !== "new") {
      e.preventDefault();
      const note = getValues("buyerNote");
      void placeOrder({ addressId: selected, buyerNote: note || undefined });
    } else {
      void submitNew(e);
    }
  };

  if (loading || !cart || addresses.isLoading) {
    return (
      <div className="container-page py-8">
        <Skeleton className="mb-6 h-9 w-48" />
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]"><Skeleton className="h-96" /><Skeleton className="h-64" /></div>
      </div>
    );
  }
  if (cart.items.length === 0 && stage === "idle") {
    return (
      <div className="container-page py-8">
        <EmptyState icon={<ShoppingBag className="h-7 w-7" aria-hidden />} title={t("cart.empty")} description={t("cart.emptyHint")} action={<Link href="/products" className={buttonClasses("primary")}>{t("home.shopNow")}</Link>} />
      </div>
    );
  }
  const blocked = cart.items.some((i) => !i.available || i.exceedsStock);

  return (
    <div className="container-page py-8">
      <PageHeader title={t("checkout.title")} />
      <form onSubmit={submit} noValidate className="grid items-start gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold"><MapPin className="h-5 w-5 text-primary" aria-hidden />{t("checkout.delivery")}</h2>
            {addresses.data && addresses.data.length > 0 && (
              <fieldset className="mb-4">
                <legend className="mb-2 text-sm font-medium text-muted">{t("checkout.savedAddresses")}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {addresses.data.map((a) => (
                    <label key={a.id} className={cn("cursor-pointer rounded-md border p-3 text-sm transition", selected === a.id ? "border-primary bg-primary-light" : "border-border hover:border-border-strong")}>
                      <input type="radio" name="address" className="sr-only" checked={selected === a.id} onChange={() => setSelected(a.id)} />
                      <span className="font-semibold">{a.label ?? a.fullName}</span>
                      {a.isDefault && <span className="ml-2 text-xs text-primary">{t("common.default")}</span>}
                      <span className="mt-1 block text-muted">{a.fullName} · {a.phone}</span>
                      <span className="block text-muted">{[a.line1, a.subCity, a.city].filter(Boolean).join(", ")}</span>
                    </label>
                  ))}
                  <label className={cn("flex cursor-pointer items-center justify-center rounded-md border border-dashed p-3 text-sm font-semibold", selected === "new" ? "border-primary bg-primary-light text-primary" : "border-border-strong text-muted")}>
                    <input type="radio" name="address" className="sr-only" checked={selected === "new"} onChange={() => setSelected("new")} />
                    + {t("checkout.newAddress")}
                  </label>
                </div>
              </fieldset>
            )}
            {selected === "new" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("checkout.fullName")} error={formState.errors.fullName?.message}>{(p) => <Input {...p} autoComplete="name" {...register("fullName")} />}</Field>
                <Field label={t("checkout.phone")} error={formState.errors.phone?.message} hint="09XXXXXXXX">{(p) => <Input {...p} type="tel" inputMode="tel" autoComplete="tel" {...register("phone")} />}</Field>
                <Field label={t("checkout.city")} error={formState.errors.city?.message}>{(p) => <Input {...p} autoComplete="address-level2" {...register("city")} />}</Field>
                <Field label={t("checkout.subCity")} optional optionalLabel={t("common.optional")} error={formState.errors.subCity?.message}>{(p) => <Input {...p} {...register("subCity")} />}</Field>
                <Field label={t("checkout.line1")} className="sm:col-span-2" error={formState.errors.line1?.message}>{(p) => <Input {...p} autoComplete="street-address" {...register("line1")} />}</Field>
                <Field label={t("checkout.notes")} optional optionalLabel={t("common.optional")} className="sm:col-span-2" error={formState.errors.notes?.message}>{(p) => <Input {...p} {...register("notes")} />}</Field>
                <Checkbox label={t("checkout.saveAddress")} {...register("saveAddress")} className="sm:col-span-2" />
              </div>
            )}
          </Card>
          <Card className="p-5">
            <Field label={t("checkout.buyerNote")} error={formState.errors.buyerNote?.message}>{(p) => <Textarea {...p} rows={3} maxLength={500} {...register("buyerNote")} />}</Field>
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          <Card className="p-5">
            <ul className="space-y-2 text-sm">
              {cart.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{i.quantity} × {localized(i.product.name, i.product.nameAm, lang)}</span>
                  <span className="shrink-0 font-medium">{money(i.lineTotalCents, lang)}</span>
                </li>
              ))}
            </ul>
          </Card>
          <OrderSummary cart={cart}>
            <Button type="submit" size="lg" className="w-full" loading={stage !== "idle"} disabled={blocked || selected === null}>
              {stage === "redirecting" ? t("checkout.redirecting") : t("checkout.placeOrder")}
            </Button>
            <p className="flex gap-2 text-xs text-muted"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{t("checkout.secure")}</p>
          </OrderSummary>
        </div>
      </form>
    </div>
  );
}
