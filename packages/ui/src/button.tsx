"use client";

import { type ButtonHTMLAttributes, type ReactNode } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  appName?: string;
};

const baseButtonStyles =
  "inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold " +
  "transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 " +
  "disabled:cursor-not-allowed disabled:opacity-60";

const primaryButtonStyles = "bg-zinc-900 text-white hover:bg-zinc-700";

export const Button = ({ children, className, appName, onClick, ...props }: ButtonProps) => {
  return (
    <button
      className={[baseButtonStyles, primaryButtonStyles, className]
        .filter(Boolean)
        .join(" ")}
      onClick={(event) => {
        if (onClick) {
          onClick(event);
          return;
        }

        if (appName) {
          alert(`Hello from your ${appName} app!`);
        }
      }}
      type="button"
      {...props}
    >
      {children}
    </button>
  );
};
