import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

export type LiveStatus = "connecting" | "live" | "offline";

interface LiveState {
  version: number;
  status: LiveStatus;
}

const LiveContext = createContext<LiveState>({ version: 0, status: "connecting" });

/**
 * Subscribes to /api/events. The server bumps `version` whenever the MCP
 * server commits to the database; every useApi hook refetches on a bump.
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LiveState>({ version: 0, status: "connecting" });

  useEffect(() => {
    const source = new EventSource("/api/events");
    source.addEventListener("open", () => setState((s) => ({ ...s, status: "live" })));
    source.addEventListener("error", () =>
      setState((s) => ({ ...s, status: source.readyState === EventSource.CLOSED ? "offline" : "connecting" })),
    );
    source.addEventListener("version", (event) => {
      const { version } = JSON.parse((event as MessageEvent<string>).data) as { version: number };
      setState({ version, status: "live" });
    });
    return () => source.close();
  }, []);

  return <LiveContext.Provider value={state}>{children}</LiveContext.Provider>;
}

export const useLive = () => useContext(LiveContext);
