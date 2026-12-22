"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import type { UserRole } from "@/lib/types";
import { buttonClasses } from "./ui/button";
import { EmptyState, Spinner } from "./ui/states";

/**
 * Client-side gate for signed-in areas. This is UX only — every protected endpoint is enforced
 * by the API (authenticate + requireRole), so bypassing this component exposes nothing.
 */
export function RequireAuth({ roles, children }: { roles?: UserRole[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  if (loading || !user) return <Spinner label={t("common.loading")} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container-page py-12">
        <EmptyState
          icon={<ShieldAlert className="h-7 w-7" aria-hidden />}
          title={t("auth.forbidden")}
          action={
            <Link href="/" className={buttonClasses("outline")}>
              {t("nav.home")}
            </Link>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}
