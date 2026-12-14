import type { Adventure, AdventureSummary, Features, SessionListItem } from "../../shared/types";
import { Icon } from "../components/Icon";
import { Chip, EmptyState, ErrorState, hpTone, Loading, Meter, SectionTitle } from "../components/ui";
import { useApi } from "../lib/api";
import { absoluteTime, humanize, plural, relativeTime } from "../lib/format";
import { useNow, useTitle } from "../lib/hooks";
import { Link } from "../lib/router";

const FEATURE_LABELS: Record<keyof Features, string> = {
  status_effects: "Conditions",
  time_tracking: "Clock",
  factions: "Factions",
  currency: "Currency",
};

function FeatureChips({ features }: { features: Features }) {
  const on = (Object.keys(FEATURE_LABELS) as (keyof Features)[]).filter((k) => features[k]);
  if (on.length === 0) return null;
  return (
    <ul className="props" aria-label="Rules in play">
      {on.map((k) => (
        <li key={k}>
          <Chip tone="info">{FEATURE_LABELS[k]}</Chip>
        </li>
      ))}
    </ul>
  );
}

export function AdventuresPage() {
  useTitle("Adventures");
  const now = useNow();
  const { data, error, reload } = useApi<AdventureSummary[]>("/api/adventures");
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">The library</p>
          <h1>Adventures</h1>
          <p className="lede">Templates the narrator can start. Add one by dropping a JSON file into the server&rsquo;s adventures folder.</p>
        </div>
      </header>
      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data ? (
        <Loading />
      ) : data.length === 0 ? (
        <EmptyState icon="book" title="The shelves are empty">
          Adventures load when the MCP server starts.
        </EmptyState>
      ) : (
        <ul className="adventure-grid">
          {data.map((a) => (
            <li key={a.id}>
              <Link to={`/adventures/${a.id}`} className="card adventure-card">
                <h2>{a.title}</h2>
                <p className="adventure-card__desc">{a.description}</p>
                <p className="adventure-card__stats small">{a.stats.map((s) => humanize(s.name)).join(" · ")}</p>
                <FeatureChips features={a.features} />
                <p className="adventure-card__foot small muted">
                  {a.session_count > 0
                    ? `${plural(a.session_count, "session")}, last ${relativeTime(a.last_played, now)}`
                    : "Not played yet"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Render template text, marking {word_list.category} placeholders. */
function Template({ text }: { text: string }) {
  const parts = text.split(/(\{[^}]+\})/g);
  return (
    <>
      {parts.map((p, i) =>
        /^\{[^}]+\}$/.test(p) ? (
          <mark key={i} className="placeholder" title="Filled from a word list when a session starts">
            {p.slice(1, -1).replace(/[._]/g, " ")}
          </mark>
        ) : (
          p
        ),
      )}
    </>
  );
}

function SessionRow({ s, now }: { s: SessionListItem; now: number }) {
  return (
    <li>
      <Link to={`/sessions/${s.id}`} className="session-row">
        <span className="session-row__name">{s.character_name ?? "Unnamed adventurer"}</span>
        <span className="session-row__where small muted">{s.location}</span>
        <span className="session-row__hp">
          <Meter value={s.hp} max={s.max_hp} tone={hpTone(s.hp, s.max_hp)} label="Health" size="sm" />
        </span>
        <time className="small muted" title={absoluteTime(s.last_activity)}>
          {relativeTime(s.last_activity, now)}
        </time>
      </Link>
    </li>
  );
}

export function AdventurePage({ id }: { id: string }) {
  const now = useNow();
  const { data: a, error, reload } = useApi<Adventure & { sessions: SessionListItem[] }>(
    `/api/adventures/${encodeURIComponent(id)}`,
  );
  useTitle(a?.title);
  if (error) return <div className="page"><ErrorState error={error} onRetry={reload} /></div>;
  if (!a) return <div className="page"><Loading /></div>;

  return (
    <div className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link to="/adventures">
          <Icon name="arrowLeft" size={14} /> Adventures
        </Link>
      </nav>
      <header className="page-head">
        <div>
          <p className="eyebrow">Adventure</p>
          <h1>{a.title}</h1>
          <p className="lede">{a.description}</p>
          <FeatureChips features={a.features} />
        </div>
      </header>

      <div className="adventure-layout">
        <div className="stack">
          <section className="card" aria-label="Opening">
            <SectionTitle icon="book">Opening</SectionTitle>
            <p className="small muted">
              Starts at <strong><Template text={a.initial_location} /></strong> with {a.starting_hp} HP
              {a.features.currency && `, ${a.currency_config.starting_amount} ${a.currency_config.name}`}
              {a.features.time_tracking && `, day ${a.time_config.starting_day} at ${a.time_config.starting_hour}:00`}.
            </p>
            <p className="prose prose--story">
              <Template text={a.initial_story} />
            </p>
          </section>

          <section aria-label="Abilities">
            <SectionTitle>Abilities</SectionTitle>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Ability</th>
                    <th scope="col">What it covers</th>
                    <th scope="col" className="num">Default</th>
                    <th scope="col" className="num">Range</th>
                  </tr>
                </thead>
                <tbody>
                  {a.stats.map((s) => (
                    <tr key={s.name}>
                      <th scope="row">{humanize(s.name)}</th>
                      <td>{s.description}</td>
                      <td className="num">{s.default_value}</td>
                      <td className="num">
                        {s.min_value} to {s.max_value}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {a.factions.length > 0 && (
            <section aria-label="Factions">
              <SectionTitle icon="flag">Factions</SectionTitle>
              <ul className="card-list card-list--compact">
                {a.factions.map((f) => (
                  <li key={f.id} className="card">
                    <h3 className="small-heading">{f.name}</h3>
                    <p className="small">{f.description}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {a.word_lists.length > 0 && (
            <section aria-label="Word lists">
              <SectionTitle>Word lists</SectionTitle>
              <div className="stack stack--sm">
                {a.word_lists.map((wl) => (
                  <details key={wl.name} className="disclosure">
                    <summary>
                      {humanize(wl.name)} <span className="muted small">{wl.description}</span>
                    </summary>
                    <dl className="wordlist">
                      {Object.entries(wl.categories).map(([cat, words]) => (
                        <div key={cat}>
                          <dt>{humanize(cat)}</dt>
                          <dd>{words.join(", ")}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                ))}
              </div>
            </section>
          )}

          <details className="disclosure">
            <summary>
              Narrator prompt <span className="muted small">May contain spoilers</span>
            </summary>
            <p className="prose prompt-text">{a.prompt}</p>
          </details>
        </div>

        <aside aria-label="Sessions">
          <SectionTitle aside={<Chip>{a.sessions.length}</Chip>}>Sessions</SectionTitle>
          {a.sessions.length === 0 ? (
            <p className="muted small">Nobody has played this one yet.</p>
          ) : (
            <ul className="session-rows">
              {a.sessions.map((s) => (
                <SessionRow key={s.id} s={s} now={now} />
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
