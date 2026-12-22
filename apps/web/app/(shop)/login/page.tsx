import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/forms/auth-forms";
import { Spinner } from "@/components/ui/states";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default function LoginPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <LoginForm />
    </Suspense>
  );
}
