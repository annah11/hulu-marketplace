import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { toast } from "sonner";
import { errorMessage, fieldErrors } from "./api";

/** Put API validation errors on their fields; anything else becomes a toast. */
export function applyApiErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, fields: readonly string[]) {
  const errors = fieldErrors(err);
  let placed = false;
  for (const [path, message] of Object.entries(errors)) {
    const field = path.split(".").pop() ?? path;
    const target = fields.includes(path) ? path : fields.includes(field) ? field : null;
    if (target) {
      setError(target as Path<T>, { message });
      placed = true;
    }
  }
  if (!placed) toast.error(errorMessage(err));
}

/** Only allow same-site relative redirects after login (prevents open redirects). */
export function safeNext(next: string | null | undefined, fallback = "/") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
