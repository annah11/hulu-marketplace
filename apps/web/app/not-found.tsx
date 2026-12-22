import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { buttonClasses } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <LogoMark className="h-14 w-14" />
      <p className="mt-6 text-sm font-semibold text-primary">404</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">Page not found</h1>
      <p className="mt-2 max-w-md text-muted">
        We couldn’t find that page. <span lang="am">ገጹ አልተገኘም።</span>
      </p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className={buttonClasses("primary")}>Go home</Link>
        <Link href="/products" className={buttonClasses("outline")}>Browse products</Link>
      </div>
    </main>
  );
}
