import type { Character, Memory, World } from "../../../shared/types";
import { Icon } from "../../components/Icon";
import {
  Chip,
  EmptyState,
  ErrorState,
  Loading,
  Properties,
  SectionTitle,
  Standing,
  standingTone,
  standingWord,
} from "../../components/ui";
import { ApiError, useApi } from "../../lib/api";
import { absoluteTime, humanize, relativeTime, signed } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { Link } from "../../lib/router";

const useWorld = (sessionId: string) => useApi<World>(`/api/sessions/${encodeURIComponent(sessionId)}/world`);

function Relationship({ value, name }: { value: number | null; name: string }) {
  if (value === null) return <span className="muted small">No standing recorded</span>;
  return (
    <div className="relationship">
      <div className="relationship__row">
        <Chip tone={standingTone(value)}>{standingWord(value)}</Chip>
        <span className="num small">{signed(value)}</span>
      </div>
      <Standing value={value} label={`${name}'s regard for you`} />
    </div>
  );
}

export function People({ sessionId }: { sessionId: string }) {
  const { data, error, reload } = useWorld(sessionId);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const strangers = data.relationships.filter((r) => !r.character_id);
  if (data.characters.length === 0 && strangers.length === 0) {
    return (
      <EmptyState icon="users" title="No one met yet">
        Characters appear when the narrator calls <code>manage_character</code>.
      </EmptyState>
    );
  }

  return (
    <div className="stack">
      <ul className="people-grid">
        {data.characters.map((c) => (
          <li key={c.id}>
            <Link to={`/sessions/${sessionId}/people/${encodeURIComponent(c.id)}`} className="card person-card">
              <header className="person-card__head">
                <h3>{c.name}</h3>
                {c.location_id === data.player_location_id && c.location_id && <Chip tone="accent">With you</Chip>}
              </header>
              <p className="person-card__where">
                <Icon name="pin" size={14} /> {c.location}
              </p>
              <p className="person-card__desc">{c.description}</p>
              <Relationship value={c.relationship} name={c.name} />
              <p className="person-card__foot small muted">
                <Icon name="thought" size={14} /> {c.memories.length === 1 ? "1 memory" : `${c.memories.length} memories`}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      {strangers.length > 0 && (
        <section aria-label="Other relationships">
          <SectionTitle>Known by name only</SectionTitle>
          <ul className="card-list card-list--compact">
            {strangers.map((r) => (
              <li key={r.name} className="card">
                <h3 className="small-heading">{r.name}</h3>
                <Relationship value={r.value} name={r.name} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const MEMORY_TONE: Record<string, "info" | "accent" | "gold"> = {
  observation: "info",
  interaction: "accent",
  rumor: "gold",
};

function MemoryItem({ m, now }: { m: Memory; now: number }) {
  return (
    <li className="memory">
      <div className="memory__head">
        <Chip tone={MEMORY_TONE[m.type] ?? "info"}>{humanize(m.type)}</Chip>
        <span className="pips" role="img" aria-label={`Importance ${m.importance} of 10`}>
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className={i < m.importance ? "is-on" : undefined} />
          ))}
        </span>
        <time className="small muted" dateTime={m.timestamp ?? undefined} title={absoluteTime(m.timestamp)}>
          {relativeTime(m.timestamp, now)}
        </time>
      </div>
      <p className="memory__text">{m.description}</p>
      {m.tags.length > 0 && (
        <ul className="props">
          {m.tags.map((t) => (
            <li key={t}>
              <Chip>#{t}</Chip>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function PersonBody({ c, sessionId }: { c: Character; sessionId: string }) {
  const now = useNow();
  return (
    <article className="person">
      <header className="person__head">
        <h2 className="person__name">{c.name}</h2>
        <p className="person__where">
          <Icon name="pin" size={15} />
          {c.location_id ? (
            <Link to={`/sessions/${sessionId}/map?loc=${encodeURIComponent(c.location_id)}`}>{c.location}</Link>
          ) : (
            c.location
          )}
        </p>
      </header>
      <p className="prose">{c.description}</p>

      <div className="person__grid">
        <section className="card" aria-label="Standing with you">
          <SectionTitle>Standing with you</SectionTitle>
          <Relationship value={c.relationship} name={c.name} />
        </section>
        {Object.keys(c.stats).length > 0 && (
          <section className="card" aria-label="Stats">
            <SectionTitle>Stats</SectionTitle>
            <dl className="mini-stats">
              {Object.entries(c.stats).map(([k, v]) => (
                <div key={k}>
                  <dt>{humanize(k)}</dt>
                  <dd className="num">{v}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {Object.keys(c.properties).length > 0 && (
          <section className="card" aria-label="Traits">
            <SectionTitle>Traits</SectionTitle>
            <Properties data={c.properties} />
          </section>
        )}
      </div>

      <section aria-label="Memories">
        <SectionTitle icon="thought" aside={<span className="small muted">Newest first</span>}>
          What {c.name} remembers
        </SectionTitle>
        {c.memories.length === 0 ? (
          <p className="muted">
            No memories yet. They are written by <code>record_event</code> and <code>add_character_memory</code>.
          </p>
        ) : (
          <ol className="memories">
            {c.memories.map((m) => (
              <MemoryItem key={m.id} m={m} now={now} />
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}

export function Person({ sessionId, characterId }: { sessionId: string; characterId: string }) {
  const { data, error, reload } = useWorld(sessionId);
  if (error) return <ErrorState error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const c = data.characters.find((x) => x.id === characterId);
  return (
    <div className="stack">
      <Link to={`/sessions/${sessionId}/people`} className="back-link">
        <Icon name="arrowLeft" size={14} /> All people
      </Link>
      {c ? <PersonBody c={c} sessionId={sessionId} /> : <ErrorState error={new ApiError(404, "Not found")} />}
    </div>
  );
}
