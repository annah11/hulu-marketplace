import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8", className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="#E8622A" />
      <path d="M16 46V20l16 14 16-14v26" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="48" cy="14" r="5" fill="#F5A623" />
    </svg>
  );
}

export function Logo({ href = "/", className, suffix }: { href?: string; className?: string; suffix?: string }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2 rounded-md", className)} aria-label="Mnalesh home">
      <LogoMark />
      <span className="text-lg font-extrabold tracking-tight text-foreground">
        Mnalesh
        <span className="ml-1.5 hidden align-middle text-sm font-semibold text-muted sm:inline" lang="am">
          ምናለሽ
        </span>
      </span>
      {suffix && <span className="rounded-sm bg-secondary px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">{suffix}</span>}
    </Link>
  );
}
