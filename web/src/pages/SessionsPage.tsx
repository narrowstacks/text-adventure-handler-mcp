import { useEffect, useState } from "react";
import type { Overview, SessionListItem, SessionListResponse } from "../../shared/types";
import { Icon } from "../components/Icon";
import { Chip, EmptyState, ErrorState, hpTone, Loading, Meter } from "../components/ui";
import { useApi } from "../lib/api";
import { absoluteTime, clock, plural, relativeTime } from "../lib/format";
import { useNow, useTitle } from "../lib/hooks";
import { Link, useSearch } from "../lib/router";

const SORTS = [
  { value: "recent", label: "Recently played" },
  { value: "oldest", label: "First started" },
  { value: "score", label: "Highest score" },
  { value: "name", label: "Name" },
];

const STATUSES = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "fallen", label: "Fallen" },
];

function OverviewStrip() {
  const { data } = useApi<Overview>("/api/overview");
  if (!data) return null;
  const items = [
    { label: "Sessions", value: data.sessions },
    { label: "Active, 48h", value: data.active_sessions },
    { label: "Actions logged", value: data.actions },
    { label: "Adventures", value: data.adventures },
  ];
  return (
    <dl className="overview">
      {items.map((i) => (
        <div key={i.label} className="overview__item">
          <dt>{i.label}</dt>
          <dd>{i.value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  );
}

function SessionCard({ s, now }: { s: SessionListItem; now: number }) {
  const fallen = s.hp <= 0;
  return (
    <li className={`session-card${fallen ? " is-fallen" : ""}`}>
      <Link to={`/sessions/${s.id}`} className="session-card__link">
        <span className="eyebrow">{s.adventure_title}</span>
        <h3 className="session-card__name">{s.character_name ?? "Unnamed adventurer"}</h3>
        <p className="session-card__where">
          <Icon name="pin" size={14} />
          {s.location || "Unknown place"}
        </p>
        <div className="session-card__hp">
          <Meter value={s.hp} max={s.max_hp} tone={hpTone(s.hp, s.max_hp)} label="Health" size="sm" />
          <span className="num">
            {fallen ? "Fallen" : `${s.hp}/${s.max_hp} HP`}
          </span>
        </div>
        {s.last_action && <p className="session-card__last">&ldquo;{s.last_action}&rdquo;</p>}
        <div className="session-card__meta">
          <span title="Score">
            <Icon name="star" size={14} /> <span className="num">{s.score}</span>
          </span>
          <span title="In-game time">
            <Icon name="clock" size={14} /> Day {s.game_day}, {clock(s.game_time)}
          </span>
          {s.quests_active > 0 && <span>{plural(s.quests_active, "open quest")}</span>}
          <time className="session-card__when" dateTime={s.last_activity ?? undefined} title={absoluteTime(s.last_activity)}>
            {relativeTime(s.last_activity, now)}
          </time>
        </div>
      </Link>
    </li>
  );
}

export function SessionsPage() {
  useTitle("Sessions");
  const now = useNow();
  const [params, setParams] = useSearch();
  const q = params.get("q") ?? "";
  const adventure = params.get("adventure") ?? "";
  const status = params.get("status") ?? "";
  const sort = params.get("sort") ?? "recent";

  // Keep typing snappy: the input is local, the URL follows after a pause.
  const [draft, setDraft] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);
  if (q !== syncedQ) {
    // The URL changed from outside the input (back button, "Clear filters").
    setSyncedQ(q);
    setDraft(q);
  }
  useEffect(() => {
    if (draft === q) return;
    const id = setTimeout(() => setParams({ q: draft || null }), 200);
    return () => clearTimeout(id);
  }, [draft, q, setParams]);

  const qs = new URLSearchParams();
  if (q) qs.set("q", q);
  if (adventure) qs.set("adventure", adventure);
  if (status) qs.set("status", status);
  if (sort !== "recent") qs.set("sort", sort);
  const { data, error, reload } = useApi<SessionListResponse>(`/api/sessions?${qs}`);
  const filtered = Boolean(q || adventure || status);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">The journal</p>
          <h1>Your adventures</h1>
          <p className="lede">Every session your narrator has run, updated live as the story unfolds.</p>
        </div>
      </header>

      <OverviewStrip />

      <div className="toolbar" role="search">
        <label className="field field--search">
          <span className="visually-hidden">Search sessions</span>
          <Icon name="search" size={16} />
          <input
            type="search"
            placeholder="Search by name, place, or last action"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <label className="field">
          <span className="field__label">Adventure</span>
          <select value={adventure} onChange={(e) => setParams({ adventure: e.target.value || null })}>
            <option value="">All adventures</option>
            {data?.adventures.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} ({a.count})
              </option>
            ))}
          </select>
        </label>
        <div className="segmented" role="group" aria-label="Status">
          {STATUSES.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={status === s.value}
              onClick={() => setParams({ status: s.value || null })}
            >
              {s.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="field__label">Sort</span>
          <select value={sort} onChange={(e) => setParams({ sort: e.target.value === "recent" ? null : e.target.value })}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data ? (
        <Loading label="Loading sessions" />
      ) : data.total === 0 ? (
        <EmptyState icon="book" title="No adventures yet">
          <p>
            Ask your AI narrator to begin one. Once it calls <code>start_adventure</code>, the session appears here on its
            own.
          </p>
        </EmptyState>
      ) : data.sessions.length === 0 ? (
        <EmptyState
          icon="search"
          title="No sessions match"
          action={
            <button type="button" className="btn" onClick={() => setParams({ q: null, adventure: null, status: null })}>
              Clear filters
            </button>
          }
        >
          Nothing in the journal fits those filters.
        </EmptyState>
      ) : (
        <>
          <p className="result-count" aria-live="polite">
            {filtered ? `${data.sessions.length} of ${plural(data.total, "session")}` : plural(data.total, "session")}
            {status === "active" && <Chip tone="info">Played in the last 48 hours</Chip>}
          </p>
          <ul className="session-grid">
            {data.sessions.map((s) => (
              <SessionCard key={s.id} s={s} now={now} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
