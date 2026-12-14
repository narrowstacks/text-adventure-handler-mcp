import { useCallback, useEffect, useRef, useState } from "react";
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
  const [state, setState] = useState<{ url: string | null; data?: T; error?: ApiError; loading: boolean }>(() => ({
    url,
    data: url ? (cache.get(url) as T | undefined) : undefined,
    loading: url !== null,
  }));
  const current = useRef(url);
  current.current = url;

  // Reset synchronously when the URL changes so we never show another page's data.
  if (state.url !== url) {
    setState({ url, data: url ? (cache.get(url) as T | undefined) : undefined, loading: url !== null });
  }

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setState((s) => (s.loading ? s : { ...s, loading: true }));
    getJson<T>(url, controller.signal)
      .then((data) => {
        cache.set(url, data);
        if (current.current === url) setState({ url, data, loading: false });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const err = error instanceof ApiError ? error : new ApiError(0, "Could not reach the journal server");
        if (current.current === url) setState((s) => ({ ...s, url, error: err, loading: false }));
      });
    return () => controller.abort();
  }, [url, version, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: state.data, error: state.data ? undefined : state.error, loading: state.loading, reload };
}
