import type { SessionDetail } from "../../../shared/types";
import { Icon } from "../../components/Icon";
import { Chip, hpTone, Meter, Stat } from "../../components/ui";
import { absoluteTime, clock, humanize, modifier, plural, relativeTime, signed, timeOfDay } from "../../lib/format";
import { useNow } from "../../lib/hooks";
import { Link } from "../../lib/router";

function effectTone(props: Record<string, unknown>, mods: Record<string, number>) {
  if (props.harmful) return "danger" as const;
  if (props.beneficial) return "success" as const;
  const sum = Object.values(mods).reduce((a, b) => a + b, 0);
  return sum < 0 ? ("danger" as const) : sum > 0 ? ("success" as const) : ("neutral" as const);
}

export function PlayerSheet({ session }: { session: SessionDetail }) {
  const now = useNow();
  const { state, adventure } = session;
  const { features } = adventure;
  const fallen = state.hp <= 0;

  // Sum active status-effect modifiers per stat (case-insensitive, like the MCP server).
  const bonus = new Map<string, number>();
  for (const e of session.status_effects) {
    for (const [stat, mod] of Object.entries(e.stat_modifiers)) {
      bonus.set(stat.toLowerCase(), (bonus.get(stat.toLowerCase()) ?? 0) + mod);
    }
  }
  const statDefs = new Map(adventure.stats.map((d) => [d.name.toLowerCase(), d]));

  return (
    <aside className="sheet" aria-label="Character sheet">
      <header className="sheet__head">
        <Link to={`/adventures/${adventure.id}`} className="eyebrow eyebrow--link">
          {adventure.title}
        </Link>
        <h1 className="sheet__name">{session.character_name ?? "Unnamed adventurer"}</h1>
        <p className="sheet__where">
          <Icon name="pin" size={15} />
          <Link to={`/sessions/${session.id}/map`}>{state.location || "Unknown place"}</Link>
        </p>
      </header>

      <div className="sheet__hp">
        <div className="sheet__hp-row">
          <span className="sheet__label">
            <Icon name="heart" size={15} /> Health
          </span>
          <span className="num sheet__hp-value">
            {fallen ? <Chip tone="danger">Fallen</Chip> : `${state.hp} / ${state.max_hp}`}
          </span>
        </div>
        <Meter value={state.hp} max={state.max_hp} tone={hpTone(state.hp, state.max_hp)} label="Health" />
      </div>

      <dl className="sheet__facts">
        <Stat icon="star" label="Score">
          <span className="num">{state.score.toLocaleString()}</span>
        </Stat>
        {(features.currency || state.currency > 0) && (
          <Stat icon="coin" label={humanize(adventure.currency_config.name)}>
            <span className="num">{state.currency.toLocaleString()}</span>
          </Stat>
        )}
        {features.time_tracking && (
          <Stat icon="clock" label="Time">
            Day {state.game_day}, <span className="num">{clock(state.game_time)}</span>{" "}
            <span className="muted">{timeOfDay(state.game_time)}</span>
          </Stat>
        )}
        <Stat icon="refresh" label="Last played">
          <time dateTime={session.last_activity ?? undefined} title={absoluteTime(session.last_activity)}>
            {relativeTime(session.last_activity, now)}
          </time>
        </Stat>
      </dl>

      <section className="sheet__section" aria-labelledby="sheet-stats">
        <h2 id="sheet-stats" className="sheet__heading">
          Abilities
        </h2>
        <ul className="abilities">
          {Object.entries(state.stats).map(([name, value]) => {
            const def = statDefs.get(name.toLowerCase());
            const b = bonus.get(name.toLowerCase()) ?? 0;
            const effective = value + b;
            return (
              <li key={name} className="ability" title={def?.description}>
                <div className="ability__row">
                  <span className="ability__name">{humanize(name)}</span>
                  <span className="ability__value num">
                    {b !== 0 && (
                      <span className={`ability__bonus ${b > 0 ? "is-pos" : "is-neg"}`} title="From status effects">
                        {signed(b)}
                      </span>
                    )}
                    {effective}
                    <span className="ability__mod" title="Roll modifier">
                      {signed(modifier(effective))}
                    </span>
                  </span>
                </div>
                <Meter
                  value={effective}
                  min={def?.min_value ?? 0}
                  max={def?.max_value ?? 20}
                  label={humanize(name)}
                  tone="accent"
                  size="sm"
                />
              </li>
            );
          })}
        </ul>
      </section>

      {session.status_effects.length > 0 && (
        <section className="sheet__section" aria-labelledby="sheet-effects">
          <h2 id="sheet-effects" className="sheet__heading">
            Conditions
          </h2>
          <ul className="effects">
            {session.status_effects.map((e) => (
              <li key={e.id} className={`effect effect--${effectTone(e.properties, e.stat_modifiers)}`}>
                <div className="effect__row">
                  <strong>{e.name}</strong>
                  <span className="effect__dur">
                    {e.duration < 0 ? "Lasting" : plural(e.duration, "turn")}
                  </span>
                </div>
                <p>{e.description}</p>
                {Object.keys(e.stat_modifiers).length > 0 && (
                  <p className="effect__mods">
                    {Object.entries(e.stat_modifiers)
                      .map(([s, m]) => `${humanize(s)} ${signed(m)}`)
                      .join(", ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}
