"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loginSchema, registerSchema } from "@mnalesh/validators";
import type { z } from "zod";
import { useAuth } from "@/lib/auth";
import { applyApiErrors, safeNext } from "@/lib/forms";
import { useI18n } from "@/lib/i18n";
import { LogoMark } from "../logo";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Field, Input } from "../ui/input";

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="container-page flex justify-center py-10 sm:py-16">
      <Card className="w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 text-center">
          <LogoMark className="mx-auto h-12 w-12" />
          <h1 className="mt-4 text-2xl font-bold">{title}</h1>
          <p className="mt-1 text-sm text-muted">{subtitle}</p>
        </div>
        {children}
        <p className="mt-6 text-center text-sm text-muted">{footer}</p>
      </Card>
    </div>
  );
}

type LoginValues = z.input<typeof loginSchema>;

export function LoginForm() {
  const { t } = useI18n();
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { register, handleSubmit, setError, formState } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const user = await login(values.email, values.password);
      router.replace(next === "/" && user.role === "ADMIN" ? "/admin" : next);
    } catch (err) {
      applyApiErrors(err, setError, ["email", "password"]);
    }
  });

  return (
    <AuthShell
      title={t("auth.loginTitle")}
      subtitle={t("auth.loginSubtitle")}
      footer={<>{t("auth.noAccount")} <Link href={`/register${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-primary hover:underline">{t("auth.createAccount")}</Link></>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("auth.email")} error={formState.errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register("email")} />}
        </Field>
        <Field label={t("auth.password")} error={formState.errors.password?.message}>
          {(p) => <Input {...p} type="password" autoComplete="current-password" {...register("password")} />}
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting}>
          {t("auth.signIn")}
        </Button>
      </form>
    </AuthShell>
  );
}

type RegisterValues = z.input<typeof registerSchema>;

export function RegisterForm() {
  const { t, lang } = useI18n();
  const { register: signUp } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const { register, handleSubmit, setError, formState } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { preferredLanguage: lang },
  });

  const onSubmit = handleSubmit(async (values) => {
    try {
      await signUp({ ...values, phone: values.phone || undefined, preferredLanguage: lang });
      router.replace(next);
    } catch (err) {
      applyApiErrors(err, setError, ["name", "email", "password", "phone"]);
    }
  });

  return (
    <AuthShell
      title={t("auth.registerTitle")}
      subtitle={t("auth.registerSubtitle")}
      footer={<>{t("auth.haveAccount")} <Link href={`/login${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-semibold text-primary hover:underline">{t("auth.signIn")}</Link></>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field label={t("auth.name")} error={formState.errors.name?.message}>
          {(p) => <Input {...p} autoComplete="name" {...register("name")} />}
        </Field>
        <Field label={t("auth.email")} error={formState.errors.email?.message}>
          {(p) => <Input {...p} type="email" autoComplete="email" {...register("email")} />}
        </Field>
        <Field label={t("auth.phoneOptional")} error={formState.errors.phone?.message} hint="09XXXXXXXX or +2519XXXXXXXX">
          {(p) => <Input {...p} type="tel" autoComplete="tel" inputMode="tel" {...register("phone")} />}
        </Field>
        <Field label={t("auth.password")} error={formState.errors.password?.message} hint={t("auth.passwordHint")}>
          {(p) => <Input {...p} type="password" autoComplete="new-password" {...register("password")} />}
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={formState.isSubmitting}>
          {t("auth.createAccount")}
        </Button>
        <p className="text-center text-xs text-muted">
          By creating an account you agree to the <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy policy</Link>.
        </p>
      </form>
    </AuthShell>
  );
}
