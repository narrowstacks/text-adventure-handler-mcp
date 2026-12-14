import { useState } from "react";
import type { SessionDetail, TimelineEntry, TimelineResponse } from "../../../shared/types";
import { D20, Icon } from "../../components/Icon";
import { Chip, EmptyState, ErrorState, Loading } from "../../components/ui";
import { useApi } from "../../lib/api";
import { absoluteTime, dayLabel, humanize, plural, signed } from "../../lib/format";
import { useNow, usePref } from "../../lib/hooks";
import { useSearch } from "../../lib/router";

type Filter = "all" | "checks" | "recaps";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "checks", label: "Checks" },
  { value: "recaps", label: "Recaps" },
];

const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const timeOf = (iso: string | null) => (iso ? timeFmt.format(new Date(iso)) : "");

function CheckResult({ entry }: { entry: Extract<TimelineEntry, { kind: "action" }> }) {
  const c = entry.check;
  if (!c) return null;
  if (c.type === "skill_check") {
    return (
      <div className={`check check--${c.success ? "success" : "danger"}`}>
        <span className="check__gauge num" aria-hidden="true">
          {c.stat_value}
        </span>
        <span className="check__math">
          {entry.stat ? humanize(entry.stat) : "Skill"} {c.stat_value} vs {c.threshold}
          <span className="muted"> ({signed(c.margin)})</span>
          {c.reason && <span className="check__reason">{c.reason}</span>}
        </span>
        <Chip tone={c.success ? "success" : "danger"}>{c.success ? "Passed" : "Fell short"}</Chip>
      </div>
    );
  }
  const crit = c.roll === 20 || c.roll === 1;
  const tone = crit ? "crit" : c.success === null ? "neutral" : c.success ? "success" : "danger";
  return (
    <div className={`check check--${c.success === false ? "danger" : c.success ? "success" : "neutral"}`}>
      <D20 value={c.roll} tone={tone} />
      <span className="check__math num">
        {c.roll} {signed(c.modifier)} = <strong>{c.total}</strong>
        {c.dc !== null && <span className="muted"> vs DC {c.dc}</span>}
        {crit && <span className="check__reason">{c.roll === 20 ? "Natural 20" : "Natural 1"}</span>}
      </span>
      {c.success !== null && <Chip tone={c.success ? "success" : "danger"}>{c.success ? "Success" : "Failure"}</Chip>}
    </div>
  );
}

function Entry({ entry, fresh }: { entry: TimelineEntry; fresh: boolean }) {
  const cls = `entry entry--${entry.kind}${fresh ? " is-new" : ""}`;
  const time = (
    <time className="entry__time" dateTime={entry.at ?? undefined} title={absoluteTime(entry.at)}>
      {timeOf(entry.at)}
    </time>
  );

  if (entry.kind === "summary") {
    return (
      <li className={cls}>
        <span className="entry__marker" aria-hidden="true">
          <Icon name="scroll" size={14} />
        </span>
        <article className="recap">
          <header className="entry__head">
            <span className="eyebrow">Chapter recap</span>
            {time}
          </header>
          <p className="recap__text">{entry.summary}</p>
          {(entry.key_events.length > 0 || entry.character_changes.length > 0) && (
            <div className="recap__lists">
              {entry.key_events.length > 0 && (
                <div>
                  <h4>Key events</h4>
                  <ul>
                    {entry.key_events.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              {entry.character_changes.length > 0 && (
                <div>
                  <h4>How people changed</h4>
                  <ul>
                    {entry.character_changes.map((e) => (
                      <li key={e}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </article>
      </li>
    );
  }

  if (entry.kind === "thought") {
    return (
      <li className={cls}>
        <span className="entry__marker" aria-hidden="true">
          <Icon name="thought" size={14} />
        </span>
        <article className="note">
          <header className="entry__head">
            <span className="eyebrow">Narrator&rsquo;s note</span>
            <Chip tone={entry.story_status === "on_track" ? "success" : "gold"}>{humanize(entry.story_status)}</Chip>
            <Chip tone={["disruptive", "cheating"].includes(entry.user_behavior) ? "danger" : "info"}>
              Player: {entry.user_behavior}
            </Chip>
            {time}
          </header>
          <p>{entry.thought}</p>
          <p className="note__plan">
            <strong>Plan:</strong> {entry.plan}
          </p>
        </article>
      </li>
    );
  }

  return (
    <li className={cls}>
      <span className={`entry__marker${entry.check ? "" : " entry__marker--plain"}`} aria-hidden="true" />
      <article className="action">
        <header className="entry__head">
          {entry.stat && <span className="eyebrow">{humanize(entry.stat)}</span>}
          {time}
        </header>
        <p className="action__text">{entry.text}</p>
        <CheckResult entry={entry} />
        {entry.score_change !== 0 && (
          <p className="action__score num">
            {signed(entry.score_change)} score
          </p>
        )}
      </article>
    </li>
  );
}

export function Journal({ session }: { session: SessionDetail }) {
  const now = useNow(60_000);
  const [showNotes, setShowNotes] = usePref<boolean>("showNarratorNotes", false);
  const [params, setParams] = useSearch();
  const filter = (params.get("show") as Filter | null) ?? "all";

  const url = `/api/sessions/${encodeURIComponent(session.id)}/timeline${showNotes ? "?thoughts=1" : ""}`;
  const { data, error, reload } = useApi<TimelineResponse>(url);

  // Entries that arrive after the first load are marked so CSS can flash them once.
  const [known, setKnown] = useState<{ url: string; ids: Set<string> } | null>(null);
  if (data && known?.url !== url) setKnown({ url, ids: new Set(data.entries.map((e) => e.id)) });
  const fresh = new Set(known?.url === url ? (data?.entries ?? []).filter((e) => !known.ids.has(e.id)).map((e) => e.id) : []);

  const entries = (data?.entries ?? []).filter((e) => {
    if (filter === "checks") return e.kind === "action" && e.check !== null;
    if (filter === "recaps") return e.kind === "summary";
    return true;
  });

  const groups: { day: string; items: TimelineEntry[] }[] = [];
  for (const e of entries) {
    const day = dayLabel(e.at, now);
    const last = groups.at(-1);
    if (last && last.day === day) last.items.push(e);
    else groups.push({ day, items: [e] });
  }

  return (
    <section aria-label="Story journal">
      <div className="subbar">
        <div className="segmented" role="group" aria-label="Show">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setParams({ show: f.value === "all" ? null : f.value })}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`toggle${showNotes ? " is-on" : ""}`}
          aria-pressed={showNotes}
          onClick={() => setShowNotes(!showNotes)}
        >
          <Icon name={showNotes ? "eye" : "eyeOff"} size={16} />
          Narrator notes
          {!showNotes && data && data.hidden_thoughts > 0 && (
            <span className="toggle__hint">{data.hidden_thoughts} hidden, may spoil</span>
          )}
        </button>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={reload} />
      ) : !data ? (
        <Loading label="Loading the journal" />
      ) : entries.length === 0 ? (
        <EmptyState icon="quill" title={filter === "all" ? "The page is still blank" : "Nothing of that kind yet"}>
          {filter === "all"
            ? "Actions, dice rolls, and recaps appear here as the narrator records them."
            : "Try another filter, or wait for the story to move on."}
        </EmptyState>
      ) : (
        <div className="timeline">
          {groups.map((g) => (
            <section key={g.day} className="timeline__day" aria-label={g.day}>
              <h3 className="timeline__date">{g.day}</h3>
              <ol className="timeline__list">
                {g.items.map((e) => (
                  <Entry key={e.id} entry={e} fresh={fresh.has(e.id)} />
                ))}
              </ol>
            </section>
          ))}
          {filter === "all" && (
            <div className="prologue">
              <span className="eyebrow">Prologue</span>
              <p>
                {session.character_name ?? "An adventurer"} set out in <em>{session.adventure.title}</em>{" "}
                {session.created_at ? `on ${absoluteTime(session.created_at)}` : ""}.
              </p>
              <p className="muted">{plural(session.counts.actions, "action")} recorded so far.</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
