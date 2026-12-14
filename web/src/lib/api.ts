import { useCallback, useEffect, useState } from "react";
import { useLive } from "./live";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: string,
  ) {
    super(message);
  }
}

// Last good response per URL, so revisiting a page renders instantly while it refreshes.
const cache = new Map<string, unknown>();

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; detail?: string };
    throw new ApiError(res.status, b.error ?? res.statusText, b.detail);
  }
  return body as T;
}

export interface ApiState<T> {
  data: T | undefined;
  error: ApiError | undefined;
  loading: boolean;
  reload: () => void;
}

/** Fetch JSON from the API and refetch whenever the database changes. */
export function useApi<T>(url: string | null): ApiState<T> {
  const { version } = useLive();
  const [tick, setTick] = useState(0);
  // Identifies one request: a new URL, a database change, or a manual reload.
  const key = url === null ? null : `${url}#${version}#${tick}`;
  const [state, setState] = useState<{ url: string | null; key?: string; data?: T; error?: ApiError }>(() => ({
    url,
    data: url ? (cache.get(url) as T | undefined) : undefined,
  }));

  // Reset during render when the URL changes so we never show another page's data.
  if (state.url !== url) {
    setState({ url, data: url ? (cache.get(url) as T | undefined) : undefined });
  }

  useEffect(() => {
    if (url === null || key === null) return;
    // Aborting on cleanup also drops responses for a URL we have navigated away from.
    const controller = new AbortController();
    getJson<T>(url, controller.signal)
      .then((data) => {
        cache.set(url, data);
        if (!controller.signal.aborted) setState({ url, key, data });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const err = error instanceof ApiError ? error : new ApiError(0, "Could not reach the journal server");
        setState((s) => ({ ...s, url, key, error: err }));
      });
    return () => controller.abort();
  }, [url, key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const loading = key !== null && state.key !== key;
  return { data: state.data, error: state.data ? undefined : state.error, loading, reload };
}
