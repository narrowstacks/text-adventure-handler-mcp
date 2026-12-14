import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Mirrors AdventureDB.init_db() in src/adventure_handler/database.py, including
// the columns added by its migrations. Timestamps use both formats the MCP
// server writes: CURRENT_TIMESTAMP (UTC) and naive local isoformat().
const SCHEMA = `
CREATE TABLE adventures (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, prompt TEXT NOT NULL,
  stats JSON NOT NULL, starting_hp INTEGER DEFAULT 10, word_lists JSON DEFAULT '[]', initial_location TEXT NOT NULL,
  initial_story TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, features JSON DEFAULT '{}',
  time_config JSON DEFAULT '{}', currency_config JSON DEFAULT '{}', factions JSON DEFAULT '[]');
CREATE TABLE narrator_thoughts (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, thought TEXT NOT NULL,
  story_status TEXT NOT NULL, plan TEXT NOT NULL, user_behavior TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE game_sessions (id TEXT PRIMARY KEY, adventure_id TEXT NOT NULL, created_at TEXT NOT NULL, last_played TEXT NOT NULL);
CREATE TABLE player_state (session_id TEXT PRIMARY KEY, hp INTEGER DEFAULT 10, max_hp INTEGER DEFAULT 10,
  score INTEGER DEFAULT 0, location TEXT NOT NULL, stats JSON NOT NULL, inventory JSON NOT NULL, quests JSON DEFAULT '[]',
  relationships JSON DEFAULT '{}', custom_data JSON, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
  currency INTEGER DEFAULT 0, game_time INTEGER DEFAULT 0, game_day INTEGER DEFAULT 1);
CREATE TABLE action_history (id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, action_text TEXT NOT NULL,
  stat_used TEXT, dice_roll JSON NOT NULL, outcome TEXT, score_change INTEGER DEFAULT 0, timestamp TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE characters (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
  location TEXT NOT NULL, stats JSON DEFAULT '{}', properties JSON DEFAULT '{}', memories JSON DEFAULT '[]', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE locations (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
  connected_to JSON DEFAULT '[]', properties JSON DEFAULT '{}', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE items (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
  location TEXT, properties JSON DEFAULT '{}', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE session_summaries (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, summary TEXT NOT NULL,
  key_events JSON DEFAULT '[]', character_changes JSON DEFAULT '[]', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE status_effects (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
  duration INTEGER NOT NULL, stat_modifiers JSON DEFAULT '{}', properties JSON DEFAULT '{}', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE factions (id TEXT PRIMARY KEY, session_id TEXT NOT NULL, name TEXT NOT NULL, description TEXT NOT NULL,
  reputation INTEGER DEFAULT 0, properties JSON DEFAULT '{}', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`;

const j = JSON.stringify;

/** Python's datetime.isoformat() for a local wall-clock time. */
const p = (n: number, w = 2) => String(n).padStart(w, "0");

export function pyLocal(d: Date): string {
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}123`;
}

/** SQLite CURRENT_TIMESTAMP format (UTC). */
export function sqliteUtc(d: Date): string {
  return d.toISOString().slice(0, 19).replace("T", " ");
}

export const NOW = new Date("2026-06-01T12:00:00Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

export function makeFixture(): { path: string; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), "adv-web-test-"));
  const path = join(dir, "fixture.db");
  const db = new Database(path, { create: true });
  db.exec(SCHEMA);

  db.query(
    `INSERT INTO adventures (id, title, description, prompt, stats, starting_hp, word_lists, initial_location, initial_story, features, currency_config, factions)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "noir",
    "The Jade Dragon Case",
    "A murder in the rain.",
    "You are a noir narrator.",
    j([{ name: "Sneak", description: "Stealth", default_value: 10, min_value: 1, max_value: 20 }]),
    10,
    j([{ name: "places", description: "Places", categories: { bar: ["Blue Lotus"] } }]),
    "{places.bar}",
    "Rain on {places.bar}.",
    j({ factions: true, currency: true, time_tracking: true }),
    j({ name: "dollars", starting_amount: 100 }),
    j([{ id: "press", name: "Press", description: "Reporters", initial_reputation: 0 }]),
  );
  db.query(
    `INSERT INTO adventures (id, title, description, prompt, stats, initial_location, initial_story) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run("caves", "Crystal Caverns", "Dig.", "Prompt", j([{ name: "Strength", description: "", default_value: 10, min_value: 0, max_value: 20 }]), "Mouth", "Dark.");
  db.query(
    `INSERT INTO adventures (id, title, description, prompt, stats, initial_location, initial_story) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run("unplayed", "Unplayed", "Nobody yet.", "Prompt", "[]", "Nowhere", "Nothing.");

  // Session A: noir, recent, rich.
  db.query("INSERT INTO game_sessions VALUES (?, ?, ?, ?)").run("sess-a", "noir", pyLocal(at(-60)), pyLocal(at(-60)));
  db.query(
    `INSERT INTO player_state (session_id, hp, max_hp, score, location, stats, inventory, quests, relationships, custom_data, updated_at, currency, game_time, game_day)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "sess-a",
    7,
    10,
    40,
    "blue lotus bar",
    j({ Sneak: 13 }),
    j([{ id: "i1", name: "Revolver", description: "Added to inventory", quantity: 1, properties: { equipped: true } }]),
    j([
      { id: "q1", title: "The Case", description: "New Quest", status: "active", objectives: ["Find body", "Ask Lana"], completed_objectives: ["Find body"], rewards: {} },
      { id: "q2", title: "Old favor", description: "", status: "completed", objectives: [], completed_objectives: [], rewards: {} },
    ]),
    j({ "Lana Diamond": 30, Stranger: -10 }),
    j({ character_name: "Scarlet Lane" }),
    sqliteUtc(at(-5)),
    90,
    14,
    2,
  );
  const action = db.query(
    "INSERT INTO action_history (session_id, action_text, stat_used, dice_roll, outcome, score_change, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  action.run("sess-a", "Search the alley", "Sneak", j({ roll: 20, modifier: 1, total: 21, dc: 12, success: true, message: "nat 20" }), "Success", 10, sqliteUtc(at(-50)));
  action.run("sess-a", "Recall the club", "Sneak", j({ type: "skill_check", stat_value: 13, threshold: 15, margin: -2, success: false, reason: "Rusty" }), "Failure", 0, sqliteUtc(at(-40)));
  action.run("sess-a", "Wait for the rain to stop", null, "{}", "Success", 10, sqliteUtc(at(-10)));
  db.query("INSERT INTO session_summaries VALUES (?, ?, ?, ?, ?, ?)").run("sum1", "sess-a", "Scarlet found a cufflink.", j(["Cufflink"]), j(["Lana warmed"]), pyLocal(at(-30)));
  db.query("INSERT INTO narrator_thoughts VALUES (?, ?, ?, ?, ?, ?, ?)").run("th1", "sess-a", "Lana is the killer.", "on_track", "Hide it.", "cooperative", pyLocal(at(-45)));

  db.query("INSERT INTO locations VALUES (?, ?, ?, ?, ?, ?, ?)").run("loc-bar", "sess-a", "Blue Lotus Bar", "Jazz.", j(["loc-alley", "Docks"]), j({}), pyLocal(at(-60)));
  db.query("INSERT INTO locations VALUES (?, ?, ?, ?, ?, ?, ?)").run("loc-alley", "sess-a", "Back Alley", "Wet.", j(["Blue Lotus Bar"]), j({ crime_scene: true }), pyLocal(at(-60)));
  db.query("INSERT INTO characters VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
    "char-lana",
    "sess-a",
    "Lana Diamond",
    "Singer.",
    "Blue Lotus Bar",
    j({ Charm: 16 }),
    j({ suspect: true }),
    j([
      { id: "m1", description: "Old memory", timestamp: pyLocal(at(-55)), type: "rumor", importance: 2, tags: [], related_entities: [] },
      { id: "m2", description: "New memory", timestamp: pyLocal(at(-20)), type: "observation", importance: 7, tags: ["x"], related_entities: [] },
    ]),
    pyLocal(at(-60)),
  );
  db.query("INSERT INTO characters VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run("char-dock", "sess-a", "Dockhand", "Big.", "Docks", "{}", "{}", "[]", pyLocal(at(-60)));
  db.query("INSERT INTO items VALUES (?, ?, ?, ?, ?, ?, ?)").run("item-1", "sess-a", "Cufflink", "Gold.", "loc-alley", j({ evidence: true }), pyLocal(at(-60)));
  db.query("INSERT INTO status_effects VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run("eff-1", "sess-a", "Followed", "Tail.", 3, j({ Sneak: -2 }), j({ harmful: true }), pyLocal(at(-15)));
  db.query("INSERT INTO status_effects VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run("eff-2", "sess-a", "Expired", "Gone.", 0, "{}", "{}", pyLocal(at(-15)));
  db.query("INSERT INTO factions VALUES (?, ?, ?, ?, ?, ?, ?)").run("sess-a_press", "sess-a", "Press", "Reporters", 55, "{}", pyLocal(at(-60)));
  db.query("INSERT INTO factions VALUES (?, ?, ?, ?, ?, ?, ?)").run("sess-a_mob", "sess-a", "Mob", "Bad men", -90, "{}", pyLocal(at(-60)));

  // Session B: caves, three days old, fallen.
  const old = new Date(NOW.getTime() - 3 * 86400_000);
  db.query("INSERT INTO game_sessions VALUES (?, ?, ?, ?)").run("sess-b", "caves", pyLocal(old), pyLocal(old));
  db.query(
    `INSERT INTO player_state (session_id, hp, max_hp, score, location, stats, inventory, custom_data, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run("sess-b", 0, 10, 90, "Mouth", j({ Strength: 15 }), "[]", j({ character_name: "Brannoc" }), sqliteUtc(old));

  db.close();
  return { path, dir };
}
