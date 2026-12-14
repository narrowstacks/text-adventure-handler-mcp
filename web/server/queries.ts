import type { Database } from "bun:sqlite";
import type {
  Adventure,
  AdventureSummary,
  Character,
  DiceCheck,
  Faction,
  Features,
  GraphNode,
  Location,
  Memory,
  Overview,
  PlayerState,
  SessionDetail,
  SessionListItem,
  SessionListResponse,
  SkillCheckResult,
  StatusEffect,
  TimelineEntry,
  TimelineResponse,
  World,
  WorldItem,
} from "../shared/types";

type Row = Record<string, unknown>;

/** Run a query, treating a missing table (fresh or very old database) as empty. */
function all(db: Database, sql: string, ...params: (string | number)[]): Row[] {
  try {
    return db.query(sql).all(...params) as Row[];
  } catch (error) {
    if (error instanceof Error && /no such (table|column)/.test(error.message)) return [];
    throw error;
  }
}

function one(db: Database, sql: string, ...params: (string | number)[]): Row | null {
  return all(db, sql, ...params)[0] ?? null;
}

function json<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || value === "") return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : v == null ? fallback : String(v));
const num = (v: unknown, fallback = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/**
 * The MCP server writes two timestamp formats: SQLite CURRENT_TIMESTAMP
 * ("YYYY-MM-DD HH:MM:SS", UTC) and Python datetime.now().isoformat() (naive
 * local time). Normalize both to ISO 8601 UTC. Naive local times are read in
 * this process's time zone, so run it with the same TZ as the MCP server.
 */
export function toIso(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) {
    return new Date(`${value.replace(" ", "T")}Z`).toISOString();
  }
  // Trim microseconds to milliseconds so every engine parses it.
  const trimmed = value.replace(/(\.\d{3})\d+/, "$1");
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

const ms = (iso: string | null): number => (iso ? Date.parse(iso) : 0);

function latest(...values: (string | null)[]): string | null {
  let best: string | null = null;
  for (const v of values) if (v && (!best || ms(v) > ms(best))) best = v;
  return best;
}

const norm = (s: string) => s.trim().toLowerCase();

/* ---------------------------------------------------------------- adventures */

const DEFAULT_FEATURES: Features = { status_effects: false, time_tracking: false, factions: false, currency: false };

function hydrateAdventure(row: Row, sessionCount = 0, lastPlayed: string | null = null): Adventure {
  const currency = { name: "gold", starting_amount: 0, ...json<Partial<Adventure["currency_config"]>>(row.currency_config, {}) };
  return {
    id: str(row.id),
    title: str(row.title),
    description: str(row.description),
    prompt: str(row.prompt),
    stats: json(row.stats, []),
    starting_hp: num(row.starting_hp, 10),
    word_lists: json(row.word_lists, []),
    initial_location: str(row.initial_location),
    initial_story: str(row.initial_story),
    features: { ...DEFAULT_FEATURES, ...json(row.features, {}) },
    time_config: { starting_hour: 8, starting_day: 1, ...json(row.time_config, {}) },
    currency_config: currency,
    currency_name: currency.name,
    factions: json(row.factions, []),
    session_count: sessionCount,
    last_played: lastPlayed,
  };
}

function toSummary(a: Adventure): AdventureSummary {
  const { id, title, description, stats, starting_hp, features, currency_name, session_count, last_played } = a;
  return { id, title, description, stats, starting_hp, features, currency_name, session_count, last_played };
}

export function listAdventures(db: Database): AdventureSummary[] {
  const sessions = listSessions(db, {}).sessions;
  return all(db, "SELECT * FROM adventures ORDER BY title COLLATE NOCASE").map((row) => {
    const mine = sessions.filter((s) => s.adventure_id === row.id);
    return toSummary(hydrateAdventure(row, mine.length, latest(...mine.map((s) => s.last_activity))));
  });
}

export function getAdventure(db: Database, id: string): (Adventure & { sessions: SessionListItem[] }) | null {
  const row = one(db, "SELECT * FROM adventures WHERE id = ?", id);
  if (!row) return null;
  const sessions = listSessions(db, { adventure: id }).sessions;
  return { ...hydrateAdventure(row, sessions.length, sessions[0]?.last_activity ?? null), sessions };
}

/* ------------------------------------------------------------------ sessions */

export interface SessionQuery {
  q?: string;
  adventure?: string;
  status?: string; // all | active | fallen
  sort?: string; // recent | oldest | score | name
}

const ACTIVE_WINDOW_MS = 48 * 3600 * 1000;

export function listSessions(db: Database, query: SessionQuery, now = Date.now()): SessionListResponse {
  const rows = all(
    db,
    `SELECT gs.id, gs.adventure_id, gs.created_at, gs.last_played,
            a.title AS adventure_title, a.currency_config, a.features,
            ps.*,
            (SELECT COUNT(*) FROM action_history h WHERE h.session_id = gs.id) AS action_count,
            (SELECT MAX(timestamp) FROM action_history h WHERE h.session_id = gs.id) AS last_action_at,
            (SELECT action_text FROM action_history h WHERE h.session_id = gs.id ORDER BY id DESC LIMIT 1) AS last_action,
            (SELECT MAX(created_at) FROM narrator_thoughts t WHERE t.session_id = gs.id) AS last_thought_at,
            (SELECT MAX(created_at) FROM session_summaries s WHERE s.session_id = gs.id) AS last_summary_at
       FROM game_sessions gs
       LEFT JOIN adventures a ON a.id = gs.adventure_id
       LEFT JOIN player_state ps ON ps.session_id = gs.id`,
  );

  const everything = rows.map((r): SessionListItem => {
    const custom = json<Row>(r.custom_data, {});
    const quests = json<{ status?: string }[]>(r.quests, []);
    const features = { ...DEFAULT_FEATURES, ...json(r.features, {}) };
    return {
      id: str(r.id),
      adventure_id: str(r.adventure_id),
      adventure_title: str(r.adventure_title, str(r.adventure_id)),
      character_name: typeof custom.character_name === "string" ? custom.character_name : null,
      location: str(r.location),
      hp: num(r.hp, 10),
      max_hp: num(r.max_hp, 10),
      score: num(r.score),
      game_day: num(r.game_day, 1),
      game_time: num(r.game_time),
      currency: features.currency ? num(r.currency) : null,
      currency_name: features.currency ? json(r.currency_config, { name: "gold" }).name ?? "gold" : null,
      created_at: toIso(r.created_at),
      last_activity: latest(
        toIso(r.last_played),
        toIso(r.updated_at),
        toIso(r.last_action_at),
        toIso(r.last_thought_at),
        toIso(r.last_summary_at),
      ),
      action_count: num(r.action_count),
      quests_active: quests.filter((q) => (q.status ?? "active") === "active").length,
      quests_done: quests.filter((q) => q.status === "completed").length,
      last_action: typeof r.last_action === "string" ? r.last_action : null,
    };
  });

  const counts = new Map<string, { id: string; title: string; count: number }>();
  for (const s of everything) {
    const entry = counts.get(s.adventure_id) ?? { id: s.adventure_id, title: s.adventure_title, count: 0 };
    entry.count += 1;
    counts.set(s.adventure_id, entry);
  }

  const q = norm(query.q ?? "");
  let filtered = everything.filter((s) => {
    if (query.adventure && s.adventure_id !== query.adventure) return false;
    if (query.status === "fallen" && s.hp > 0) return false;
    if (query.status === "active" && (s.hp <= 0 || now - ms(s.last_activity) > ACTIVE_WINDOW_MS)) return false;
    if (!q) return true;
    return [s.character_name ?? "", s.adventure_title, s.location, s.id, s.last_action ?? ""].some((f) =>
      norm(f).includes(q),
    );
  });

  const byName = (s: SessionListItem) => norm(s.character_name ?? s.adventure_title);
  const sorters: Record<string, (a: SessionListItem, b: SessionListItem) => number> = {
    recent: (a, b) => ms(b.last_activity) - ms(a.last_activity),
    oldest: (a, b) => ms(a.created_at) - ms(b.created_at),
    score: (a, b) => b.score - a.score || ms(b.last_activity) - ms(a.last_activity),
    name: (a, b) => byName(a).localeCompare(byName(b)),
  };
  filtered = filtered.sort(sorters[query.sort ?? "recent"] ?? sorters.recent);

  return {
    sessions: filtered,
    total: everything.length,
    adventures: [...counts.values()].sort((a, b) => a.title.localeCompare(b.title)),
  };
}

export function getOverview(db: Database, now = Date.now()): Overview {
  const sessions = listSessions(db, {}, now).sessions;
  return {
    sessions: sessions.length,
    adventures: num(one(db, "SELECT COUNT(*) AS c FROM adventures")?.c),
    active_sessions: sessions.filter((s) => now - ms(s.last_activity) <= ACTIVE_WINDOW_MS).length,
    actions: num(one(db, "SELECT COUNT(*) AS c FROM action_history")?.c),
  };
}

function hydrateState(row: Row): PlayerState {
  return {
    hp: num(row.hp, 10),
    max_hp: num(row.max_hp, 10),
    score: num(row.score),
    location: str(row.location),
    stats: json(row.stats, {}),
    inventory: json<PlayerState["inventory"]>(row.inventory, []).map((i) => ({
      ...i,
      quantity: num(i.quantity, 1),
      properties: i.properties ?? {},
    })),
    quests: json<PlayerState["quests"]>(row.quests, []).map((q) => ({
      ...q,
      description: q.description ?? "",
      status: q.status ?? "active",
      objectives: q.objectives ?? [],
      completed_objectives: q.completed_objectives ?? [],
      rewards: q.rewards ?? {},
    })),
    relationships: json(row.relationships, {}),
    custom_data: json(row.custom_data, {}),
    currency: num(row.currency),
    game_time: num(row.game_time),
    game_day: num(row.game_day, 1),
    updated_at: toIso(row.updated_at),
  };
}

const countOf = (db: Database, table: string, id: string) =>
  num(one(db, `SELECT COUNT(*) AS c FROM ${table} WHERE session_id = ?`, id)?.c);

export function getSession(db: Database, id: string): SessionDetail | null {
  const row = one(db, "SELECT * FROM game_sessions WHERE id = ?", id);
  if (!row) return null;
  const stateRow = one(db, "SELECT * FROM player_state WHERE session_id = ?", id) ?? {};
  const advRow = one(db, "SELECT * FROM adventures WHERE id = ?", str(row.adventure_id)) ?? {
    id: row.adventure_id,
    title: row.adventure_id,
  };
  const state = hydrateState(stateRow);
  const listed = listSessions(db, {}).sessions.find((s) => s.id === id);
  const effects = all(db, "SELECT * FROM status_effects WHERE session_id = ? ORDER BY created_at", id)
    .filter((e) => num(e.duration) !== 0)
    .map(
      (e): StatusEffect => ({
        id: str(e.id),
        name: str(e.name),
        description: str(e.description),
        duration: num(e.duration),
        stat_modifiers: json(e.stat_modifiers, {}),
        properties: json(e.properties, {}),
        created_at: toIso(e.created_at),
      }),
    );
  return {
    id,
    adventure: hydrateAdventure(advRow),
    character_name: typeof state.custom_data.character_name === "string" ? state.custom_data.character_name : null,
    created_at: toIso(row.created_at),
    last_activity: listed?.last_activity ?? toIso(row.last_played),
    state,
    status_effects: effects,
    counts: {
      actions: countOf(db, "action_history", id),
      thoughts: countOf(db, "narrator_thoughts", id),
      summaries: countOf(db, "session_summaries", id),
      characters: countOf(db, "characters", id),
      locations: countOf(db, "locations", id),
      items: countOf(db, "items", id),
      factions: countOf(db, "factions", id),
    },
  };
}

/* ------------------------------------------------------------------ timeline */

function parseCheck(raw: unknown): DiceCheck | SkillCheckResult | null {
  const d = json<Row>(raw, {});
  if (d.type === "skill_check") {
    return {
      type: "skill_check",
      stat_value: num(d.stat_value),
      threshold: num(d.threshold),
      margin: num(d.margin),
      success: Boolean(d.success),
      reason: typeof d.reason === "string" ? d.reason : null,
    };
  }
  if (typeof d.roll === "number") {
    return {
      type: "dice",
      roll: d.roll,
      modifier: num(d.modifier),
      total: num(d.total, d.roll),
      dc: typeof d.dc === "number" ? d.dc : null,
      success: typeof d.success === "boolean" ? d.success : null,
      message: str(d.message),
    };
  }
  return null;
}

export function getTimeline(
  db: Database,
  sessionId: string,
  opts: { thoughts?: boolean; limit?: number } = {},
): TimelineResponse {
  // Each entry keeps its insertion sequence so same-second entries keep a stable order.
  const entries: (TimelineEntry & { seq: number })[] = [];

  all(db, "SELECT * FROM action_history WHERE session_id = ? ORDER BY id", sessionId).forEach((r) =>
    entries.push({
      kind: "action",
      id: `a${str(r.id)}`,
      at: toIso(r.timestamp),
      text: str(r.action_text),
      stat: typeof r.stat_used === "string" ? r.stat_used : null,
      outcome: typeof r.outcome === "string" ? r.outcome : null,
      score_change: num(r.score_change),
      check: parseCheck(r.dice_roll),
      seq: num(r.id),
    }),
  );

  all(db, "SELECT * FROM session_summaries WHERE session_id = ? ORDER BY created_at", sessionId).forEach((r, i) =>
    entries.push({
      kind: "summary",
      id: `s${str(r.id)}`,
      at: toIso(r.created_at),
      summary: str(r.summary),
      key_events: json(r.key_events, []),
      character_changes: json(r.character_changes, []),
      seq: i,
    }),
  );

  const thoughts = all(db, "SELECT * FROM narrator_thoughts WHERE session_id = ? ORDER BY created_at", sessionId);
  if (opts.thoughts) {
    thoughts.forEach((r, i) =>
      entries.push({
        kind: "thought",
        id: `t${str(r.id)}`,
        at: toIso(r.created_at),
        thought: str(r.thought),
        story_status: str(r.story_status),
        plan: str(r.plan),
        user_behavior: str(r.user_behavior),
        seq: i,
      }),
    );
  }

  entries.sort((a, b) => ms(b.at) - ms(a.at) || b.seq - a.seq);
  const limit = Math.max(1, Math.min(opts.limit ?? 500, 2000));
  return {
    entries: entries.slice(0, limit).map(({ seq: _seq, ...e }) => e as TimelineEntry),
    hidden_thoughts: opts.thoughts ? 0 : thoughts.length,
  };
}

/* --------------------------------------------------------------------- world */

export function reputationLevel(rep: number): string {
  if (rep > 80) return "Revered";
  if (rep > 50) return "Honored";
  if (rep > 20) return "Friendly";
  if (rep >= -20) return "Neutral";
  if (rep >= -50) return "Unfriendly";
  if (rep >= -80) return "Hostile";
  return "Hated";
}

export function getWorld(db: Database, sessionId: string): World | null {
  const stateRow = one(db, "SELECT * FROM player_state WHERE session_id = ?", sessionId);
  if (!stateRow && !one(db, "SELECT id FROM game_sessions WHERE id = ?", sessionId)) return null;
  const state = hydrateState(stateRow ?? {});

  const locations = all(db, "SELECT * FROM locations WHERE session_id = ? ORDER BY created_at", sessionId).map(
    (r): Location => ({
      id: str(r.id),
      name: str(r.name),
      description: str(r.description),
      connected_to: json(r.connected_to, []),
      properties: json(r.properties, {}),
      created_at: toIso(r.created_at),
    }),
  );

  // Locations are referenced by id or by name, depending on how the narrator wrote them.
  const lookup = new Map<string, string>();
  for (const l of locations) {
    lookup.set(norm(l.name), l.id);
    lookup.set(norm(l.id), l.id);
  }
  const resolve = (ref: string | null | undefined) => (ref ? (lookup.get(norm(ref)) ?? null) : null);

  const relationshipFor = (name: string) => {
    const key = Object.keys(state.relationships).find((k) => norm(k) === norm(name));
    return key === undefined ? null : num(state.relationships[key]);
  };

  const characters = all(db, "SELECT * FROM characters WHERE session_id = ? ORDER BY name COLLATE NOCASE", sessionId).map(
    (r): Character => ({
      id: str(r.id),
      name: str(r.name),
      description: str(r.description),
      location: str(r.location),
      location_id: resolve(str(r.location)),
      stats: json(r.stats, {}),
      properties: json(r.properties, {}),
      memories: json<Memory[]>(r.memories, [])
        .map((m) => ({
          id: str(m.id),
          description: str(m.description),
          timestamp: toIso(m.timestamp),
          type: str(m.type, "observation"),
          importance: num(m.importance, 1),
          tags: m.tags ?? [],
          related_entities: m.related_entities ?? [],
        }))
        .sort((a, b) => ms(b.timestamp) - ms(a.timestamp)),
      relationship: relationshipFor(str(r.name)),
      created_at: toIso(r.created_at),
    }),
  );

  const items = all(db, "SELECT * FROM items WHERE session_id = ? ORDER BY name COLLATE NOCASE", sessionId).map(
    (r): WorldItem => ({
      id: str(r.id),
      name: str(r.name),
      description: str(r.description),
      location: typeof r.location === "string" ? r.location : null,
      location_id: resolve(typeof r.location === "string" ? r.location : null),
      properties: json(r.properties, {}),
      created_at: toIso(r.created_at),
    }),
  );

  const factions = all(db, "SELECT * FROM factions WHERE session_id = ? ORDER BY reputation DESC", sessionId).map(
    (r): Faction => ({
      id: str(r.id),
      name: str(r.name),
      description: str(r.description),
      reputation: num(r.reputation),
      level: reputationLevel(num(r.reputation)),
      properties: json(r.properties, {}),
    }),
  );

  // Graph: known locations plus placeholders for names referenced but never created.
  const nodes = new Map<string, GraphNode>();
  const ensure = (ref: string): string => {
    const id = resolve(ref);
    if (id) return id;
    const key = `ref:${norm(ref)}`;
    if (!nodes.has(key)) nodes.set(key, { id: key, name: ref, known: false, here: false, npcs: 0, items: 0 });
    return key;
  };
  for (const l of locations) nodes.set(l.id, { id: l.id, name: l.name, known: true, here: false, npcs: 0, items: 0 });

  const edgeSet = new Set<string>();
  const edges: [string, string][] = [];
  for (const l of locations) {
    for (const ref of l.connected_to) {
      const target = ensure(ref);
      if (target === l.id) continue;
      const key = [l.id, target].sort().join("|");
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push([l.id, target]);
    }
  }

  const playerLocationId = state.location ? ensure(state.location) : null;
  if (playerLocationId) nodes.get(playerLocationId)!.here = true;
  for (const c of characters) if (c.location) nodes.get(ensure(c.location))!.npcs += 1;
  for (const i of items) if (i.location) nodes.get(ensure(i.location))!.items += 1;

  const byName = new Map(characters.map((c) => [norm(c.name), c.id]));
  return {
    player_location: state.location,
    player_location_id: playerLocationId,
    locations,
    characters,
    items,
    factions,
    relationships: Object.entries(state.relationships)
      .map(([name, value]) => ({ name, value: num(value), character_id: byName.get(norm(name)) ?? null }))
      .sort((a, b) => b.value - a.value),
    graph: { nodes: [...nodes.values()], edges },
  };
}
