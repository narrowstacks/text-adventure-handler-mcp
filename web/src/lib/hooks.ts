import { useEffect, useState } from "react";

/** Re-render on an interval so relative times stay fresh. */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useTitle(title: string | undefined) {
  useEffect(() => {
    document.title = title ? `${title} | Adventure Journal` : "Adventure Journal";
  }, [title]);
}

/** A boolean or string preference persisted in localStorage. */
export function usePref<T extends string | boolean>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  const set = (v: T) => {
    setValue(v);
    try {
      localStorage.setItem(key, JSON.stringify(v));
    } catch {
      // storage unavailable (private mode); keep in memory
    }
  };
  return [value, set];
}
