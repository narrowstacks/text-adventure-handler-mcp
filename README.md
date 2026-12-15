# Text Adventure Handler MCP

An MCP (Model Context Protocol) server that enables AI agents to run interactive text adventures with persistent game state, dice-based action resolution, adventure-specific character stats, and dynamic world management.

**Fastest start:** in Claude Desktop, install
[text-adventure-handler.mcpb](https://github.com/narrowstacks/text-adventure-handler-mcp/releases/latest/download/text-adventure-handler.mcpb)
and ask Claude to start a text adventure. In Claude Code, run
`/plugin install text-adventure-handler --marketplace narrowstacks/text-adventure-handler-mcp`, then
`/text-adventure-handler:play`.

## Features

- **Adventure Management**: Store multiple text adventure templates with customizable prompts
- **Character Creation**: Players can name their character and roll stats (4d6 drop lowest) or use custom/default values
- **Game Sessions**: Track player progress across multiple parallel games
- **Dynamic Stats**: Define custom stats per adventure (e.g., D&D classes have STR/DEX/INT, sci-fi has PILOT/TECH/PERSUADE)
- **Dice System**: d20-based action resolution with stat modifiers and difficulty classes
- **Progress Persistence**: SQLite database stores all game state, history, and world changes
- **Advanced World Management**:
  - **Dynamic Entities**: Create and manage Characters, Locations, and Items on-the-fly
  - **Economy System**: Track currency, buy/sell items, and manage transactions
  - **Time Tracking**: Manage game time, day/night cycles, and time-based events
  - **Faction System**: Track reputation with different groups (Hostile to Revered)
  - **Status Effects**: Apply temporary buffs or debuffs with duration tracking
  - **Memory & Perception**: NPCs witness events and form memories that influence their behavior
- **AI Narrator Tools**:
  - **Internal Monologue**: `narrator_thought` allows the AI to plan story beats privately
  - **Batch Execution**: `execute_batch` allows performing multiple game actions in a single turn for efficiency
  - **Word Randomization**: Predefined or AI-generated word lists for dynamic names and descriptions
- **Concise MCP Descriptions**: Optimized for AI context usage
- **Modern MCP**: FastMCP 4, tool titles and safety annotations, structured errors, resources, a `play_adventure` prompt, and stdio or Streamable HTTP transports
- **Claude Desktop Extension**: A one-click `.mcpb` bundle attached to every release
- **Claude Code Plugin**: One-command install from this repo's plugin marketplace, with a narrator `/play` skill
- **Web UI (optional)**: A read-only companion screen that follows your games live: character sheet, story journal with dice results, quests, inventory, a map of known places, NPC memories, and faction standing

## Installation

### Claude Desktop

1. Download
   [text-adventure-handler.mcpb](https://github.com/narrowstacks/text-adventure-handler-mcp/releases/latest/download/text-adventure-handler.mcpb).
2. Double-click the file, or drag it into Claude Desktop's **Settings → Extensions**, and
   click **Install**.
3. Ask Claude to start a text adventure, or pick the **play_adventure** prompt.

Claude Desktop runs the server with its built-in uv, so you don't need Python or uv installed.

**Database path** (optional, in the extension's settings) is the SQLite file that holds your
games. Leave it empty to use `~/.text-adventure-handler/adventure_handler.db`, the same file
the Claude Code plugin and the web UI use.

If the extension fails to install or start, your Claude Desktop may predate built-in uv
support. Each release also has a fallback bundle, `text-adventure-handler-uvx-<version>.mcpb`,
which runs your system's `uvx` to fetch the server from PyPI. It needs
[uv](https://docs.astral.sh/uv/) installed and on your `PATH`. Download it from the
[latest release](https://github.com/narrowstacks/text-adventure-handler-mcp/releases/latest).

### Claude Code plugin

Install the MCP server and a `/text-adventure-handler:play` skill in one step:

```
/plugin install text-adventure-handler --marketplace narrowstacks/text-adventure-handler-mcp
```

Or in two steps, from a terminal:

```bash
claude plugin marketplace add narrowstacks/text-adventure-handler-mcp
claude plugin install text-adventure-handler@text-adventure-handler
```

The plugin runs the server with `uvx`, so it needs [uv](https://docs.astral.sh/uv/). Then run
`/text-adventure-handler:play` (optionally with an adventure or session id). Game state
is stored in `~/.text-adventure-handler/adventure_handler.db`, shared with the web UI. To use a
different file, run `/plugin configure text-adventure-handler@text-adventure-handler` and set
**Database path**, or pass `--config db_path=/path/to/adventure.db` at install time.

### Quick Start with uvx

The options below need [uv](https://docs.astral.sh/uv/), which fetches a suitable Python
automatically. Installing with pip instead requires Python 3.11+.

The easiest way to use this MCP server is via `uvx`, which fetches and runs the package automatically:

```bash
# Run the MCP server (stdio, for local MCP clients)
uvx text-adventure-handler-mcp

# With a custom database path
uvx text-adventure-handler-mcp --db-path /path/to/adventure.db

# Serve over Streamable HTTP instead of stdio
uvx text-adventure-handler-mcp --transport http --host 127.0.0.1 --port 8000
```

Other flags: `--log-level` (logs go to stderr). The database path can also be set with the
`ADVENTURE_DB_PATH` environment variable; the default is `~/.text-adventure-handler/adventure_handler.db`.

### Install with pip/uv

```bash
# Using uv
uv pip install text-adventure-handler-mcp

# Using pip
pip install text-adventure-handler-mcp
```

## Web UI Interface

The web UI is a read-only companion screen for your games. Keep it open next to your AI client and it updates on its own as the narrator calls tools. It never writes to the database: the MCP server stays the only writer, so the UI cannot desync the narrator.

What it shows:

- **Sessions**: every game, with search, adventure and status filters, and sorting
- **Character sheet**: HP, abilities with roll modifiers, conditions, currency, and in-game time
- **Journal**: actions merged with dice rolls, skill checks, and chapter recaps, newest first. Narrator notes are hidden behind a spoiler toggle
- **Quests, Inventory, Map, People, Factions**: objectives, carried and placed items, a graph of connected locations, NPCs with their memories and standing, and faction reputation
- **Adventures**: the catalog, with abilities, opening text, word lists, and who has played each one

Every view has its own URL, so you can bookmark or share a deep link. It has light and dark themes and works at phone width.

The web UI is distributed as a Docker image, separately from the PyPI package.

### Running the Web UI

#### Option 1: Pre-built Docker image (recommended)

```bash
docker run -p 3000:3000 \
  -v ~/.text-adventure-handler:/data:ro \
  -e TZ="$(readlink /etc/localtime | sed 's#.*/zoneinfo/##')" \
  ghcr.io/narrowstacks/text-adventure-handler-mcp:latest
```

Or with Docker Compose (requires cloning the repo):

```bash
git clone https://github.com/narrowstacks/text-adventure-handler-mcp.git
cd text-adventure-handler-mcp/web
docker compose up
```

#### Option 2: Build the image from source

```bash
cd text-adventure-handler-mcp/web
docker compose -f docker-compose.dev.yml up --build
```

#### Option 3: Run with Bun, no Docker

Requires [Bun](https://bun.sh) 1.4.5 or newer.

```bash
cd text-adventure-handler-mcp/web
bun install
bun run build
bun run start
```

The dashboard is at [http://localhost:3000](http://localhost:3000).

### Web UI Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DB_PATH` | `~/.text-adventure-handler/adventure_handler.db` (`/data/adventure_handler.db` in Docker) | SQLite file to read. `ADVENTURE_DB_PATH` also works, so one variable can serve both the MCP server and the UI |
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` (`0.0.0.0` in Docker) | Interface to listen on |
| `LIVE_POLL_MS` | `500` | How often to check the database for changes |
| `TZ` | system zone | Set it to the MCP server's time zone; some timestamps are stored in local time |
| `HOST_DB_DIR` | `~/.text-adventure-handler` | Docker Compose only: the host folder mounted read-only at `/data` |

The container mounts the whole database folder rather than the single file, so SQLite can see the journal file while the MCP server is writing. If your database lives elsewhere:

```bash
HOST_DB_DIR=/path/to/folder docker compose up
```

If the database does not exist yet, the UI says so and picks it up as soon as the MCP server creates it.

### Development Mode

```bash
cd web
bun install
DB_PATH=/path/to/a/test.db bun run dev   # API and frontend with hot reload on port 3000
bun run check                            # typecheck, lint, and tests
```

To get a database with sample sessions to look at, `bun run seed /tmp/demo.db` drives the real MCP tools to create one. See [`web/README.md`](web/README.md) for details.

## Manual configuration (advanced)

Claude Desktop users should install the [extension](#claude-desktop) and Claude Code users the
[plugin](#claude-code-plugin). For other stdio MCP clients, or to edit Claude Desktop's
`claude_desktop_config.json` by hand, use:

```json
{
  "mcpServers": {
    "text-adventure": {
      "command": "uvx",
      "args": ["text-adventure-handler-mcp"],
      "env": { "ADVENTURE_DB_PATH": "/path/to/adventure.db" }
    }
  }
}
```

Omit `env` to use the default database. To run a local checkout, use `"command": "uv"` and
`"args": ["run", "--directory", "/path/to/text-adventure-handler-mcp", "text-adventure-handler-mcp"]`.
Restart the client after editing its config.

## Quick Start

In Claude Code with the plugin, run `/text-adventure-handler:play` (optionally followed by an
adventure id such as `noir_detective`, or a session id to resume). In other clients, use the
server's `play_adventure` prompt, or ask the AI to start a text adventure. Under the hood it does this:

### 1. Initial Instructions

The server provides a helper tool to understand the workflow:

```
Tool: initial_instructions()
Returns: Overview of available adventures and how to start.
```

### 2. List Available Adventures

```
Tool: list_adventures()
Returns: List of adventure metadata (id, title, description)
```

### 3. Start a Game Session

```
Tool: start_adventure(
  adventure_id="fantasy_dungeon",
  character_name="Aragorn",
  roll_stats=True
)
```

## Narrator Workflow

This MCP is designed to help the AI act as a competent Game Master (GM). The recommended workflow for every turn is:

1.  **Analyze User Input**: Understand what the player wants to do.
2.  **Plan (Internal Monologue)**: Use `narrator_thought` to:
    - Check if the action follows rules.
    - Determine necessary stat checks (DC).
    - Plan story consequences.
    - Decide on tool calls.
3.  **Execute Actions**: Use `execute_batch` (or individual tools) to update the game state (move, inventory, combat, etc.).
4.  **Narrate**: Describe the outcome to the player based on the tool results.

## MCP Tools Reference

### Core Workflow

| Tool                             | Purpose                                                                     |
| :------------------------------- | :-------------------------------------------------------------------------- |
| `initial_instructions()`         | Get started guide and list of adventures.                                   |
| `get_rules(section_name?)`       | Retrieve specific rule sections (guidelines, mechanics, etc.).              |
| `narrator_thought(...)`          | **CRITICAL**: Log internal thoughts, story status, and plans before acting. |
| `execute_batch(commands)`        | **CRITICAL**: Execute multiple state-changing tools in one go.              |
| `list_adventures()`              | List available adventure templates.                                         |
| `list_sessions(limit?)`          | List recent sessions to resume.                                             |
| `start_adventure(...)`           | Begin a new game session.                                                   |
| `continue_adventure(session_id)` | Resume an existing session.                                                 |

### Game Mechanics

| Tool                | Purpose                                            |
| :------------------ | :------------------------------------------------- |
| `take_action(...)`  | Perform a general skill check or narrative action. |
| `combat_round(...)` | Resolve a round of combat (Player vs Enemy).       |
| `roll_check(...)`   | Make a specific stat check or raw d20 roll.        |
| `skill_check(...)`  | Deterministic stat-vs-threshold check (no roll), for dialogue and skill gates. |
| `modify_state(...)` | Modify HP, stats, score, or location.              |
| `update_quest(...)` | Start, update, or complete quests.                 |

### World Management (Modular)

| Tool                        | Purpose                                                          |
| :-------------------------- | :--------------------------------------------------------------- |
| `manage_character(...)`     | Create, Read, Update, Delete, List NPCs/Characters.              |
| `manage_location(...)`      | Create, Read, Update, Delete, List Locations.                    |
| `manage_item(...)`          | Create, Read, Update, Delete, List Items in the world.           |
| `manage_faction(...)`       | Create factions and manage reputation/relationships.             |
| `manage_economy(...)`       | Handle currency, buying, selling, and item transfers.            |
| `manage_time(...)`          | Advance time, set time, or get current game time/day.            |
| `manage_status_effect(...)` | Apply, remove, or list temporary status effects (buffs/debuffs). |

### Perception & Memory

| Tool                        | Purpose                                                                                                                                               |
| :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `record_event(...)`         | Log a public event at a location. Updates witnesses' memories automatically.                                                                          |
| `add_character_memory(...)` | Implant a specific memory (rumor/secret) into an NPC.                                                                                                 |
| `interact_npc(...)`         | Simple relationship update (deprecated in favor of `manage_faction` or `record_event` for complex interactions, but still useful for simple changes). |

### State & Information (Consolidated)

| Tool                    | Purpose                                                                       |
| :---------------------- | :---------------------------------------------------------------------------- |
| `get_session_info(...)` | Get state, history, character memories, and nearby entities in a single call. |
| `manage_inventory(...)` | Add, remove, update, check, list, or use inventory items.                     |
| `manage_summary(...)`   | Create, get, or delete session summaries for long-term continuity.            |

### Content Generation

| Tool                            | Purpose                                                              |
| :------------------------------ | :------------------------------------------------------------------- |
| `randomize_word(...)`           | Get a random name/place/item from predefined lists or AI generation. |
| `generate_initial_content(...)` | Helper to generate a custom opening scenario before starting.        |

### Resources and Prompts

Read-only resources (JSON unless noted):

| URI                                   | Contents                                   |
| :------------------------------------ | :----------------------------------------- |
| `adventure://prompt/{adventure_id}`   | Adventure prompt template (Markdown)       |
| `session://state/{session_id}`        | Current player state                       |
| `session://history/{session_id}`      | Last 100 actions                           |
| `session://characters/{session_id}`   | NPCs in the session                        |
| `session://locations/{session_id}`    | Locations in the session                   |
| `session://items/{session_id}`        | Items in the session                       |

Prompt: `play_adventure(adventure_id?, session_id?)` starts or resumes a narrated game.

### Protocol Notes

- Every tool has a title and MCP annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`,
  `openWorldHint`), so clients can tell lookups like `get_session_info` apart from state changes
  like `manage_character(action="delete")`.
- Failed calls return MCP tool errors (`isError: true`) with a message saying what to fix, for
  example an unknown session id. They are not success results with an `error` field.
- The server sends `instructions` on connect telling the client to call `initial_instructions` first.

## Sample Adventures

### 1. The Crystal Caverns (`fantasy_dungeon`)

Classic fantasy dungeon crawl.

- **Stats**: Strength, Dexterity, Intelligence, Wisdom, Charisma.
- **Features**: Monsters, traps, magic, and loot.

### 2. Station Anomaly (`scifi_station`)

Deep-space horror and mystery.

- **Stats**: Piloting, Technical, Combat, Persuade.
- **Features**: Hacking, alien threats, system repairs.

### 3. The Jade Dragon Case (`noir_detective`)

Gritty urban murder mystery.

- **Stats**: Investigation, Intimidate, Sneak, Street_Smarts.
- **Features**: Interrogation, clues, moral ambiguity.

### 4. Checkout Chaos (`checkout_chaos`)

Post-apocalyptic survival comedy in a mega-mart.

- **Stats**: Scavenge, Improvisation, Diplomacy, Cart_Control.
- **Features**: Crafting weapons from junk, aisle factions, absurd corporate announcements.

### 5. Clockwork Conspiracy (`clockwork_conspiracy`)

Steampunk political intrigue.

- **Stats**: Engineering, Panache, Shadowstep, Duel.
- **Features**: Gadgets, high-society galas, rooftop chases, secret plots.

### 6. Shadows of the Cursed Shores (`cursed_shores`)

Nautical horror and piracy.

- **Stats**: Swordplay, Seamanship, Cunning, Grit.
- **Features**: Ship management, ghost crews, cursed treasure, naval combat.

### 7. The Void Claim (`void_claim`)

Sci-fi insurance investigation in a derelict ship.

- **Stats**: Investigation, Tech-Ops, Corporate Protocol, Survival.
- **Features**: Bio-horrors, corporate bureaucracy, forensic analysis.

## Creating Custom Adventures

Create a JSON file in `src/adventure_handler/adventures/`:

```json
{
  "id": "my_adventure",
  "title": "Adventure Title",
  "description": "Short description",
  "prompt": "System prompt for AI...",
  "stats": [ ... ],
  "word_lists": [ ... ],
  "initial_location": "Starting Location",
  "initial_story": "Opening narrative..."
}
```

Refer to existing JSON files for the structure of `stats`, `word_lists`, and other configuration options like `currency_config` or `time_config`.

## Unified Tool Design

The MCP tools follow a consolidated design pattern to optimize context usage and simplify the API:

### Information Gathering - `get_session_info()`

Retrieve multiple types of game information in a single call:

```python
info = get_session_info(
    session_id,
    include_state=True,              # Current location, stats, HP, inventory
    include_history=True,             # Recent action history
    include_character_memories="Merchant",  # NPC memories
    include_nearby_characters=True,   # Characters at current location
    include_available_items=True,     # Items at current location
    history_limit=10,
    memory_limit=10
)
```

### Inventory Management - `manage_inventory()`

All inventory operations through a single tool:

```python
# Add item
manage_inventory(session_id, action="add", item_name="Sword", quantity=1)

# Remove item
manage_inventory(session_id, action="remove", item_name="Potion")

# Check if item exists
manage_inventory(session_id, action="check", item_name="Key")

# List all inventory
manage_inventory(session_id, action="list")

# Use/consume item
manage_inventory(session_id, action="use", item_name="Healing Potion")

# Update item properties
manage_inventory(session_id, action="update", item_name="Sword",
                 properties={"enchanted": True})
```

### Session Summaries - `manage_summary()`

Create and retrieve story summaries for long-term continuity:

```python
# Create summary when ending a play session
manage_summary(session_id, action="create",
               summary="Player defeated the dragon...",
               key_events=["Found magic sword", "Met wizard"],
               character_changes=["Gained confidence", "Lost innocence"])

# Get all summaries to recap the story
manage_summary(session_id, action="get")

# Get only the latest summary
manage_summary(session_id, action="get_latest")

# Delete a specific summary
manage_summary(session_id, action="delete", summary_id="abc123")
```

### State Modifications - `modify_state()`

All player state changes through action-based API:

```python
# Heal/damage HP
modify_state(session_id, action="hp", value=-10, reason="Fell down stairs")

# Modify stats (temporary or permanent changes)
modify_state(session_id, action="stat", stat_name="Dexterity", value=-1)

# Award/deduct points
modify_state(session_id, action="score", value=100)

# Move to new location
modify_state(session_id, action="location", value="Hospital")
```

## Development

```bash
uv sync                  # install, including dev dependencies
uv run pytest            # tests (unit + protocol tests through the in-memory MCP client)
uv run ruff check        # lint
uv run python -m adventure_handler --db-path /tmp/dev.db   # run against a throwaway DB
python scripts/build_mcpb.py                            # build the .mcpb bundles into dist/ (needs Node)
MCPB_DIST=dist uv run pytest -m mcpb                    # smoke-test the built bundles
```

## License

MIT License - See LICENSE file for details
