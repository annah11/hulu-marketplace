import { useEffect, useState } from "react";

export function useDebouncedValue<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

const HISTORY_KEY = "mnalesh_search_history";
const MAX_HISTORY = 8;

export const searchHistory = {
  read(): string[] {
    try {
      const v = JSON.parse(window.localStorage.getItem(HISTORY_KEY) ?? "[]");
      return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string").slice(0, MAX_HISTORY) : [];
    } catch {
      return [];
    }
  },
  add(term: string) {
    const q = term.trim();
    if (!q) return;
    const next = [q, ...searchHistory.read().filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, MAX_HISTORY);
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  },
  clear() {
    window.localStorage.removeItem(HISTORY_KEY);
  },
};
