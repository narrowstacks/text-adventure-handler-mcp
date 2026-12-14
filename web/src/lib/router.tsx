import { type AnchorHTMLAttributes, type MouseEvent, useCallback, useSyncExternalStore } from "react";

// A small History API router. The app has a handful of routes, so this is
// all it needs: deep links, back/forward, and query-string state.

const listeners = new Set<() => void>();
const notify = () => {
  for (const fn of listeners) fn();
};

if (typeof window !== "undefined") window.addEventListener("popstate", notify);

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const snapshot = () => window.location.pathname + window.location.search;

export function navigate(to: string, { replace = false } = {}) {
  if (to === snapshot()) return;
  const samePath = new URL(to, window.location.origin).pathname === window.location.pathname;
  window.history[replace ? "replaceState" : "pushState"](null, "", to);
  notify();
  if (!samePath) window.scrollTo({ top: 0 });
}

/** Current path plus query string; re-renders on navigation. */
export function useHref(): string {
  return useSyncExternalStore(subscribe, snapshot, () => "/");
}

export function usePath(): string {
  return useHref().split("?")[0] ?? "/";
}

export function useSearch(): [URLSearchParams, (updates: Record<string, string | null>) => void] {
  const href = useHref();
  const params = new URLSearchParams(href.split("?")[1] ?? "");
  const update = useCallback((updates: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    navigate(window.location.pathname + (qs ? `?${qs}` : ""), { replace: true });
  }, []);
  return [params, update];
}

/** Match "/sessions/:id/people/:cid" style patterns. Returns params or null. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const s = path.split("/").filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    const seg = p[i]!;
    if (seg.startsWith(":")) params[seg.slice(1)] = decodeURIComponent(s[i]!);
    else if (seg !== s[i]) return null;
  }
  return params;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; replace?: boolean };

export function Link({ to, replace, onClick, children, ...rest }: LinkProps) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (rest.target && rest.target !== "_self") return;
    e.preventDefault();
    navigate(to, { replace });
  };
  return (
    <a href={to} onClick={handle} {...rest}>
      {children}
    </a>
  );
}
