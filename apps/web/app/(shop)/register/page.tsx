import { Suspense } from "react";
import type { Metadata } from "next";
import { RegisterForm } from "@/components/forms/auth-forms";
import { Spinner } from "@/components/ui/states";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <RegisterForm />
    </Suspense>
  );
}
