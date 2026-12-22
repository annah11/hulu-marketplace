import type { ReactNode } from "react";

export function StaticPage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return (
    <div className="container-page max-w-3xl py-10">
      <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
      {updated && <p className="mt-1 text-sm text-muted">Last updated {updated}</p>}
      <div className="mt-8 space-y-6 leading-relaxed text-foreground [&_h2]:mt-8 [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-muted [&_ul]:space-y-1 [&_ul]:text-muted">{children}</div>
    </div>
  );
}
