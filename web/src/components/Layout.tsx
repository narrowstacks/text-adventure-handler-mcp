import type { ReactNode } from "react";
import type { Health } from "../../shared/types";
import { useApi } from "../lib/api";
import { useLive } from "../lib/live";
import { Link, usePath } from "../lib/router";
import { type ThemePref, useTheme } from "../lib/theme";
import { Icon } from "./Icon";

const NAV = [
  { to: "/", label: "Sessions", match: (p: string) => p === "/" || p.startsWith("/sessions") },
  { to: "/adventures", label: "Adventures", match: (p: string) => p.startsWith("/adventures") },
];

function LiveIndicator() {
  const { status } = useLive();
  const text = { live: "Live", connecting: "Connecting", offline: "Offline" }[status];
  const hint = {
    live: "Updates appear as the narrator writes them",
    connecting: "Reconnecting to the journal server",
    offline: "Lost contact with the journal server",
  }[status];
  return (
    <span className={`live live--${status}`} title={hint} role="status" aria-live="polite">
      <span className="live__dot" aria-hidden="true" />
      {text}
    </span>
  );
}

const NEXT_THEME: Record<ThemePref, ThemePref> = { system: "light", light: "dark", dark: "system" };
const THEME_ICON = { system: "monitor", light: "sun", dark: "moon" } as const;

function ThemeToggle() {
  const [pref, setPref] = useTheme();
  return (
    <button
      type="button"
      className="icon-btn"
      onClick={() => setPref(NEXT_THEME[pref])}
      aria-label={`Theme: ${pref}. Switch to ${NEXT_THEME[pref]}`}
      title={`Theme: ${pref}`}
    >
      <Icon name={THEME_ICON[pref]} />
    </button>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const path = usePath();
  const health = useApi<Health>("/api/health");
  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="masthead">
        <div className="masthead__inner">
          <Link to="/" className="brand" aria-label="Adventure Journal, home">
            <span className="brand__mark" aria-hidden="true">
              <Icon name="quill" size={20} />
            </span>
            <span className="brand__name">Adventure Journal</span>
          </Link>
          <nav className="topnav" aria-label="Main">
            {NAV.map((item) => (
              <Link key={item.to} to={item.to} aria-current={item.match(path) ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="masthead__tools">
            <LiveIndicator />
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="main" className="main" tabIndex={-1}>
        {children}
      </main>
      <footer className="colophon">
        <span>Read-only companion to the Text Adventure Handler MCP server.</span>
        {health.data && (
          <span className="colophon__path" title="Database path">
            {health.data.db_path}
          </span>
        )}
      </footer>
    </div>
  );
}
