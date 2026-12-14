# Adventure Journal (web UI)

A read-only companion screen for the Text Adventure Handler MCP server. It reads the server's SQLite database and updates live while an AI narrator plays in another window.

It never writes. The MCP server is the only writer; a second writer would desync the narrator. Every API route is a `GET`, and the database is opened with `readonly` and `PRAGMA query_only`.

## Features

- **Sessions**: search by name, place, or last action; filter by adventure and status (active in the last 48 hours, fallen); sort by recency, start date, score, or name. Filters live in the URL.
- **Character sheet**: HP, abilities with roll modifiers and status-effect adjustments, conditions, score, currency, and in-game time.
- **Journal**: actions, d20 rolls, skill checks, and chapter recaps in one timeline grouped by day. Narrator notes (`narrator_thought`) are spoilers, so they stay hidden until you turn them on.
- **Quests**: objectives with progress, grouped by status.
- **Inventory**: what the player carries, plus items placed around the world.
- **Map**: a graph of known locations built from `connected_to`, with who and what is at each place. Places that are mentioned but never created show as dashed.
- **People**: NPCs with their standing toward the player and their memories, newest first.
- **Factions**: reputation from -100 to 100 with the server's level names.
- **Adventures**: the catalog, with abilities, opening text (word-list placeholders highlighted), word lists, factions, and the sessions played.
- **Live updates**: the server polls `PRAGMA data_version` and the file's stat, then pushes a change event over server-sent events. Open pages refetch, and new journal entries flash once.
- Light and dark themes (follows the system until you pick one), layouts down to phone width, keyboard focus states, and reduced-motion support.

## Run it

### Docker

```bash
docker run -p 3000:3000 \
  -v ~/.text-adventure-handler:/data:ro \
  -e TZ="$(readlink /etc/localtime | sed 's#.*/zoneinfo/##')" \
  ghcr.io/narrowstacks/text-adventure-handler-mcp:latest
```

Or `docker compose up` in this folder (`docker compose -f docker-compose.dev.yml up --build` to build locally). Compose mounts `${HOST_DB_DIR:-~/.text-adventure-handler}` read-only at `/data`.

The folder is mounted, not just the `.db` file, so SQLite inside the container can see the journal file during the MCP server's writes.

### Bun

Requires Bun 1.4.5 or newer.

```bash
bun install
bun run build
bun run start          # serves dist/ on http://127.0.0.1:3000
```

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DB_PATH` | `~/.text-adventure-handler/adventure_handler.db` (`/data/adventure_handler.db` in Docker) | SQLite file to read. Falls back to `ADVENTURE_DB_PATH` |
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` (`0.0.0.0` in Docker) | Interface to listen on |
| `LIVE_POLL_MS` | `500` | Change-detection interval |
| `TZ` | system zone | Use the MCP server's zone. Python stores some timestamps as naive local time, and the UI reads them in its own zone |

If the database file is missing, the UI shows how to fix it and starts reading as soon as the file appears.

## Develop

```bash
bun install
DB_PATH=/tmp/demo.db bun run dev   # one process: API + frontend with hot reload
bun run check                      # tsc, oxlint, bun test
```

Get a realistic database without touching your real one:

```bash
bun run seed /tmp/demo.db
```

`scripts/seed_demo_db.py` calls the real MCP tool functions (`start_adventure`, `take_action`, `skill_check`, `manage_location`, `add_character_memory`, and so on) to build four sessions across four bundled adventures. It refuses to overwrite a file or to write inside `~/.text-adventure-handler`.

### Layout

```
server/            Bun.serve: read-only JSON API, SSE, and the built frontend
  store.ts         read-only connection and change detection
  queries.ts       SQL and JSON hydration (timestamps normalized to UTC ISO)
  api.ts           routes
  test/            bun test against a fixture database
shared/types.ts    API types shared by server and client
src/               React app (no UI framework, plain CSS with design tokens)
  styles/tokens.css  colors, type scale, spacing, motion
scripts/           demo database seeder
```

### API

All `GET`, all JSON except `/api/events`.

| Route | Returns |
| --- | --- |
| `/api/health` | database path and status (`ok`, `missing`, `error`) |
| `/api/overview` | totals for the home page |
| `/api/sessions?q=&adventure=&status=&sort=` | filtered, sorted session list plus per-adventure counts |
| `/api/sessions/:id` | state, adventure, status effects, counts |
| `/api/sessions/:id/timeline?thoughts=1&limit=` | merged journal; narrator notes only with `thoughts=1` |
| `/api/sessions/:id/world` | locations, graph, characters with memories, items, factions, relationships |
| `/api/adventures`, `/api/adventures/:id` | catalog and detail |
| `/api/events` | server-sent events, `event: version` on every database change |
