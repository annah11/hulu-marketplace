import { type JSX, type ReactNode } from "react";

const baseCardStyles =
  "rounded-xl border border-zinc-200 bg-white p-6 shadow-sm transition-shadow " +
  "hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950";

type CardProps = {
  className?: string;
  title?: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
};

export function Card({
  className,
  title,
  description,
  children,
  footer,
}: CardProps): JSX.Element {
  return (
    <article className={[baseCardStyles, className].filter(Boolean).join(" ")}>
      {title ? <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3> : null}
      {description ? (
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      ) : null}
      {children ? <div className="mt-4">{children}</div> : null}
      {footer ? <div className="mt-6 border-t border-zinc-200 pt-4 dark:border-zinc-800">{footer}</div> : null}
    </article>
  );
}
