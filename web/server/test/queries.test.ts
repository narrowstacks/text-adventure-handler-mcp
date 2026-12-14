import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAdventure, getOverview, getSession, getTimeline, getWorld, listAdventures, listSessions, reputationLevel, toIso } from "../queries";
import { makeFixture, NOW } from "./fixture";

let db: Database;
let dir: string;
const now = NOW.getTime();

beforeAll(() => {
  const f = makeFixture();
  dir = f.dir;
  db = new Database(f.path, { readonly: true, strict: true });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("toIso", () => {
  test("reads SQLite CURRENT_TIMESTAMP as UTC", () => {
    expect(toIso("2026-06-01 12:00:00")).toBe("2026-06-01T12:00:00.000Z");
  });
  test("reads naive Python isoformat as local time", () => {
    const local = new Date(2026, 5, 1, 9, 30, 0, 250);
    expect(toIso("2026-06-01T09:30:00.250999")).toBe(local.toISOString());
  });
  test("returns null for junk", () => {
    expect(toIso("")).toBeNull();
    expect(toIso(null)).toBeNull();
    expect(toIso("not a date")).toBeNull();
  });
});

describe("listSessions", () => {
  test("lists everything, most recent first by default", () => {
    const res = listSessions(db, {}, now);
    expect(res.total).toBe(2);
    expect(res.sessions.map((s) => s.id)).toEqual(["sess-a", "sess-b"]);
    const a = res.sessions[0]!;
    expect(a.character_name).toBe("Scarlet Lane");
    expect(a.adventure_title).toBe("The Jade Dragon Case");
    expect(a.action_count).toBe(3);
    expect(a.last_action).toBe("Wait for the rain to stop");
    expect(a.quests_active).toBe(1);
    expect(a.quests_done).toBe(1);
    expect(a.currency).toBe(90);
    expect(a.currency_name).toBe("dollars");
    // updated_at (UTC, -5 min) is the newest of all its timestamps
    expect(a.last_activity).toBe(new Date(now - 5 * 60_000).toISOString());
    expect(res.sessions[1]!.currency).toBeNull();
  });

  test("searches name, place, adventure, and last action", () => {
    expect(listSessions(db, { q: "scarlet" }, now).sessions.map((s) => s.id)).toEqual(["sess-a"]);
    expect(listSessions(db, { q: "CAVERNS" }, now).sessions.map((s) => s.id)).toEqual(["sess-b"]);
    expect(listSessions(db, { q: "rain to stop" }, now).sessions.map((s) => s.id)).toEqual(["sess-a"]);
    expect(listSessions(db, { q: "nothing matches" }, now).sessions).toEqual([]);
  });

  test("filters by adventure and status", () => {
    expect(listSessions(db, { adventure: "caves" }, now).sessions.map((s) => s.id)).toEqual(["sess-b"]);
    expect(listSessions(db, { status: "fallen" }, now).sessions.map((s) => s.id)).toEqual(["sess-b"]);
    expect(listSessions(db, { status: "active" }, now).sessions.map((s) => s.id)).toEqual(["sess-a"]);
  });

  test("sorts by score, name, and age", () => {
    expect(listSessions(db, { sort: "score" }, now).sessions[0]!.id).toBe("sess-b");
    expect(listSessions(db, { sort: "name" }, now).sessions[0]!.character_name).toBe("Brannoc");
    expect(listSessions(db, { sort: "oldest" }, now).sessions[0]!.id).toBe("sess-b");
  });

  test("reports per-adventure counts for the filter menu", () => {
    expect(listSessions(db, {}, now).adventures).toEqual([
      { id: "caves", title: "Crystal Caverns", count: 1 },
      { id: "noir", title: "The Jade Dragon Case", count: 1 },
    ]);
  });
});

test("getOverview counts sessions active in the last 48 hours", () => {
  expect(getOverview(db, now)).toEqual({ sessions: 2, adventures: 3, active_sessions: 1, actions: 3 });
});

describe("getSession", () => {
  test("hydrates state, adventure, and counts", () => {
    const s = getSession(db, "sess-a")!;
    expect(s.character_name).toBe("Scarlet Lane");
    expect(s.state.hp).toBe(7);
    expect(s.state.quests[0]!.completed_objectives).toEqual(["Find body"]);
    expect(s.adventure.features).toEqual({ status_effects: false, time_tracking: true, factions: true, currency: true });
    expect(s.counts).toEqual({ actions: 3, thoughts: 1, summaries: 1, characters: 2, locations: 2, items: 1, factions: 2 });
  });
  test("drops expired status effects", () => {
    expect(getSession(db, "sess-a")!.status_effects.map((e) => e.name)).toEqual(["Followed"]);
  });
  test("returns null for an unknown id", () => {
    expect(getSession(db, "nope")).toBeNull();
  });
});

describe("getTimeline", () => {
  test("merges actions and recaps newest first, hiding narrator notes", () => {
    const t = getTimeline(db, "sess-a");
    expect(t.entries.map((e) => e.kind)).toEqual(["action", "summary", "action", "action"]);
    expect(t.hidden_thoughts).toBe(1);
  });
  test("includes narrator notes when asked, in time order", () => {
    const t = getTimeline(db, "sess-a", { thoughts: true });
    expect(t.entries.map((e) => e.id)).toEqual(["a3", "ssum1", "a2", "tth1", "a1"]);
    expect(t.hidden_thoughts).toBe(0);
  });
  test("parses dice rolls and skill checks", () => {
    const entries = getTimeline(db, "sess-a").entries;
    const byText = (text: string) => entries.find((e) => e.kind === "action" && e.text === text);
    expect(byText("Search the alley")).toMatchObject({ check: { type: "dice", roll: 20, total: 21, dc: 12, success: true } });
    expect(byText("Recall the club")).toMatchObject({ check: { type: "skill_check", stat_value: 13, threshold: 15, success: false } });
    expect(byText("Wait for the rain to stop")).toMatchObject({ check: null });
  });
  test("respects the limit", () => {
    expect(getTimeline(db, "sess-a", { limit: 2 }).entries).toHaveLength(2);
  });
});

describe("getWorld", () => {
  test("resolves location references by id or name and adds placeholders", () => {
    const w = getWorld(db, "sess-a")!;
    const names = Object.fromEntries(w.graph.nodes.map((n) => [n.id, n]));
    expect(Object.keys(names).sort()).toEqual(["loc-alley", "loc-bar", "ref:docks"]);
    expect(names["ref:docks"]!.known).toBe(false);
    // bar -> alley (by id) and alley -> bar (by name) collapse into one edge
    expect(w.graph.edges).toHaveLength(2);
  });
  test("marks the player location case-insensitively and counts NPCs and items", () => {
    const w = getWorld(db, "sess-a")!;
    expect(w.player_location_id).toBe("loc-bar");
    const bar = w.graph.nodes.find((n) => n.id === "loc-bar")!;
    expect(bar).toMatchObject({ here: true, npcs: 1 });
    expect(w.graph.nodes.find((n) => n.id === "ref:docks")!.npcs).toBe(1);
    expect(w.graph.nodes.find((n) => n.id === "loc-alley")!.items).toBe(1);
  });
  test("attaches relationships and sorts memories newest first", () => {
    const w = getWorld(db, "sess-a")!;
    const lana = w.characters.find((c) => c.name === "Lana Diamond")!;
    expect(lana.relationship).toBe(30);
    expect(lana.memories.map((m) => m.id)).toEqual(["m2", "m1"]);
    expect(w.relationships).toEqual([
      { name: "Lana Diamond", value: 30, character_id: "char-lana" },
      { name: "Stranger", value: -10, character_id: null },
    ]);
  });
  test("labels faction standing like the MCP server", () => {
    const w = getWorld(db, "sess-a")!;
    expect(w.factions.map((f) => [f.name, f.level])).toEqual([
      ["Press", "Honored"],
      ["Mob", "Hated"],
    ]);
    expect([81, 51, 21, 0, -21, -51, -81].map(reputationLevel)).toEqual([
      "Revered",
      "Honored",
      "Friendly",
      "Neutral",
      "Unfriendly",
      "Hostile",
      "Hated",
    ]);
  });
  test("returns null for an unknown session", () => {
    expect(getWorld(db, "nope")).toBeNull();
  });
});

describe("adventures", () => {
  test("lists by title with session counts", () => {
    const list = listAdventures(db);
    expect(list.map((a) => [a.id, a.session_count])).toEqual([
      ["caves", 1],
      ["noir", 1],
      ["unplayed", 0],
    ]);
    expect(list.find((a) => a.id === "noir")!.currency_name).toBe("dollars");
  });
  test("detail includes template text and sessions", () => {
    const a = getAdventure(db, "noir")!;
    expect(a.initial_story).toBe("Rain on {places.bar}.");
    expect(a.sessions.map((s) => s.id)).toEqual(["sess-a"]);
    expect(getAdventure(db, "nope")).toBeNull();
  });
});

test("an empty database file reads as empty, not as an error", () => {
  const path = join(dir, "empty.db");
  writeFileSync(path, "");
  const empty = new Database(path, { readonly: true });
  expect(listSessions(empty, {}).sessions).toEqual([]);
  expect(listAdventures(empty)).toEqual([]);
  expect(getOverview(empty)).toEqual({ sessions: 0, adventures: 0, active_sessions: 0, actions: 0 });
  empty.close();
});
