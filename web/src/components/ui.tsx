import type { ReactNode } from "react";
import type { Json } from "../../shared/types";
import type { ApiError } from "../lib/api";
import { formatValue, humanize } from "../lib/format";
import { Icon, type IconName } from "./Icon";
import { Link } from "../lib/router";

export type Tone = "neutral" | "accent" | "success" | "danger" | "gold" | "info";

export function Chip({ children, tone = "neutral", title }: { children: ReactNode; tone?: Tone; title?: string }) {
  return (
    <span className={`chip chip--${tone}`} title={title}>
      {children}
    </span>
  );
}

/** Horizontal gauge. `value` is clamped into [min, max]. */
export function Meter({
  value,
  min = 0,
  max,
  label,
  tone = "accent",
  size = "md",
}: {
  value: number;
  min?: number;
  max: number;
  label: string;
  tone?: Tone;
  size?: "sm" | "md";
}) {
  const span = max - min || 1;
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  return (
    <div
      className={`meter meter--${size} meter--${tone}`}
      role="meter"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div className="meter__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Diverging bar for values in [-100, 100] such as reputation and relationships. */
export function Standing({ value, label }: { value: number; label: string }) {
  const pct = Math.min(100, Math.abs(value)) / 2;
  return (
    <div
      className="standing"
      role="meter"
      aria-label={label}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <div
        className={`standing__fill ${value >= 0 ? "is-pos" : "is-neg"}`}
        style={value >= 0 ? { left: "50%", width: `${pct}%` } : { right: "50%", width: `${pct}%` }}
      />
      <div className="standing__mid" />
    </div>
  );
}

export const hpTone = (hp: number, max: number): Tone => {
  const r = max > 0 ? hp / max : 0;
  if (r <= 0.25) return "danger";
  if (r <= 0.5) return "gold";
  return "success";
};

export function standingWord(v: number): string {
  if (v > 80) return "Devoted";
  if (v > 50) return "Friendly";
  if (v > 20) return "Warm";
  if (v >= -20) return "Neutral";
  if (v >= -50) return "Wary";
  if (v >= -80) return "Hostile";
  return "Nemesis";
}

export const standingTone = (v: number): Tone => (v > 20 ? "success" : v < -20 ? "danger" : "neutral");

export function Properties({ data, exclude = [] }: { data: Json; exclude?: string[] }) {
  // `false` flags carry no information worth a chip (e.g. "locked: false").
  const entries = Object.entries(data).filter(([k, v]) => !exclude.includes(k) && v !== false && v !== null);
  if (entries.length === 0) return null;
  return (
    <ul className="props" aria-label="Properties">
      {entries.map(([key, value]) =>
        value === true ? (
          <li key={key}>
            <Chip>{humanize(key)}</Chip>
          </li>
        ) : (
          <li key={key}>
            <Chip>
              <span className="chip__key">{humanize(key)}</span> {formatValue(value)}
            </Chip>
          </li>
        ),
      )}
    </ul>
  );
}

export function SectionTitle({ children, icon, aside }: { children: ReactNode; icon?: IconName; aside?: ReactNode }) {
  return (
    <div className="section-title">
      <h2>
        {icon && <Icon name={icon} size={16} />}
        {children}
      </h2>
      {aside}
    </div>
  );
}

export function EmptyState({
  icon = "compass",
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty__icon">
        <Icon name={icon} size={28} />
      </div>
      <h3 className="empty__title">{title}</h3>
      {children && <div className="empty__body">{children}</div>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: ApiError; onRetry?: () => void }) {
  if (error.status === 404) {
    return (
      <EmptyState icon="compass" title="Nothing written here" action={<Link className="btn" to="/">Back to sessions</Link>}>
        This page does not exist in the journal. It may have been deleted, or the link is mistyped.
      </EmptyState>
    );
  }
  if (error.status === 503) {
    return <DatabaseMissing detail={error.detail} />;
  }
  return (
    <div className="empty empty--error" role="alert">
      <div className="empty__icon">
        <Icon name="x" size={28} />
      </div>
      <h3 className="empty__title">The ink smudged</h3>
      <div className="empty__body">
        {error.message}
        {error.status === 0 && <p>Is the journal server still running?</p>}
      </div>
      {onRetry && (
        <div className="empty__action">
          <button type="button" className="btn" onClick={onRetry}>
            <Icon name="refresh" size={16} /> Try again
          </button>
        </div>
      )}
    </div>
  );
}

export function DatabaseMissing({ detail }: { detail?: string }) {
  return (
    <EmptyState icon="book" title="No journal found yet">
      <p>
        The web UI reads the MCP server&rsquo;s SQLite database, and it could not open it
        {detail ? ` (${detail.toLowerCase()})` : ""}.
      </p>
      <p>
        Start the MCP server once so it creates the database, or set <code>DB_PATH</code> to its location. This page
        updates on its own when the file appears.
      </p>
    </EmptyState>
  );
}

export function Skeleton({ lines = 3, block = false }: { lines?: number; block?: boolean }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {block && <div className="skeleton__block" />}
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton__line" style={{ width: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="loading" role="status" aria-live="polite">
      <span className="visually-hidden">{label}</span>
      <Skeleton lines={4} block />
    </div>
  );
}

export function Stat({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="stat-line">
      <dt>
        <Icon name={icon} size={15} />
        {label}
      </dt>
      <dd>{children}</dd>
    </div>
  );
}
