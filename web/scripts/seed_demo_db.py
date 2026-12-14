"""Build a demo database by driving the real MCP tool functions.

Usage (from the repo root):
    uv run python web/scripts/seed_demo_db.py /path/to/demo.db

Never point this at your real database. It refuses to overwrite an existing file.
Timestamps are spaced with short sleeps (SEED_PACE seconds, default 1.05) so the
story timeline has a stable order, then each session is shifted back in time so
the session list has a realistic spread of "last played" values.
"""

import asyncio
import os
import sqlite3
import sys
from pathlib import Path

if len(sys.argv) != 2:
    sys.exit("usage: seed_demo_db.py <output.db>")

OUT = Path(sys.argv[1]).expanduser().resolve()
if OUT.exists():
    sys.exit(f"refusing to overwrite existing file: {OUT}")
if ".text-adventure-handler" in OUT.parts:
    sys.exit("refusing to write inside ~/.text-adventure-handler")

os.environ["ADVENTURE_DB_PATH"] = str(OUT)

import adventure_handler.server as srv  # noqa: E402

PACE = float(os.environ.get("SEED_PACE", "1.05"))


def tool(name):
    t = getattr(srv, name)
    return getattr(t, "fn", t)


async def call(name, **kwargs):
    result = await tool(name)(**kwargs)
    if isinstance(result, dict) and "error" in result:
        raise RuntimeError(f"{name}({kwargs}) failed: {result['error']}")
    return result


async def beat():
    """Pause so the next timeline entry gets a distinct timestamp."""
    await asyncio.sleep(PACE)


async def make_locations(sid, specs):
    """Create locations, then wire connections by id."""
    ids = {}
    for name, desc, props in specs:
        res = await call(
            "manage_location",
            session_id=sid,
            action="create",
            location_data={"name": name, "description": desc, "properties": props},
        )
        ids[name] = res["location_id"]
    return ids


async def connect(sid, ids, edges):
    adj = {}
    for a, b in edges:
        adj.setdefault(a, []).append(ids[b])
    for name, targets in adj.items():
        await call(
            "manage_location",
            session_id=sid,
            action="update",
            location_id=ids[name],
            location_data={"connected_to": targets},
        )


async def npc(sid, name, desc, location, stats=None, props=None):
    res = await call(
        "manage_character",
        session_id=sid,
        action="create",
        character_data={
            "name": name,
            "description": desc,
            "location": location,
            "stats": stats or {},
            "properties": props or {},
        },
    )
    return res["character_id"]


async def item(sid, name, desc, location, props=None):
    await call(
        "manage_item",
        session_id=sid,
        action="create",
        item_data={"name": name, "description": desc, "location": location, "properties": props or {}},
    )


async def thought(sid, text, status, plan, behavior="cooperative"):
    await call(
        "narrator_thought",
        session_id=sid,
        thought=text,
        story_status=status,
        plan=plan,
        user_behavior=behavior,
    )
    await beat()


async def act(sid, text, stat=None, dc=10):
    await call("take_action", session_id=sid, action=text, stat_name=stat, difficulty_class=dc)
    await beat()


async def skill(sid, text, stat, threshold, reason=None):
    await call("skill_check", session_id=sid, action=text, stat_name=stat, threshold=threshold, reason=reason)
    await beat()


async def summary(sid, text, events, changes):
    await call(
        "manage_summary",
        session_id=sid,
        action="create",
        summary=text,
        key_events=events,
        character_changes=changes,
    )
    await beat()


async def seed_noir():
    s = await call(
        "start_adventure",
        adventure_id="noir_detective",
        character_name="Scarlet Lane",
        custom_stats={"Investigation": 15, "Intimidate": 11, "Sneak": 13, "Street_Smarts": 14},
    )
    sid = s["session_id"]
    await call("modify_state", session_id=sid, action="location", value="Blue Lotus Bar")

    locs = await make_locations(
        sid,
        [
            ("Precinct 9", "A sweating brick station house. The coffee is older than the case files.", {"safe": True}),
            ("Blue Lotus Bar", "Low ceilings, lower lights. A jazz trio plays to nobody in particular.", {"open_late": True}),
            ("Chinatown Market", "Crates of bok choy and rumors stacked to the awnings.", {"crowded": True}),
            ("The Golden Dragon", "A restaurant with a jade dragon in the window and a back room nobody admits to.", {"owner": "Mr. Wu"}),
            ("Pier 17", "Fog, rope, and a warehouse the Union swears is empty.", {"dangerous": True}),
            ("Roselli Estate", "Iron gates, trimmed hedges, and two men who never blink.", {"locked": True}),
            ("Back Alley", "Wet cobbles behind the Golden Dragon. A smear of blood the rain missed.", {"crime_scene": True}),
        ],
    )
    await connect(
        sid,
        locs,
        [
            ("Precinct 9", "Chinatown Market"),
            ("Chinatown Market", "Blue Lotus Bar"),
            ("Chinatown Market", "The Golden Dragon"),
            ("The Golden Dragon", "Back Alley"),
            ("Back Alley", "Pier 17"),
            ("Blue Lotus Bar", "Roselli Estate"),
            ("Precinct 9", "Roselli Estate"),
        ],
    )

    await npc(sid, "Lana Diamond", "Torch singer at the Blue Lotus. Knew the victim better than she lets on.", "Blue Lotus Bar", {"Charm": 16}, {"suspect": True})
    await npc(sid, "Don Roselli", "Head of the Roselli family. Speaks softly, owns the stick.", "Roselli Estate", {"Influence": 18}, {"faction": "roselli_family", "dangerous": True})
    await npc(sid, "Sgt. Okafor", "Your one honest contact at Precinct 9. Tired, loyal, underpaid.", "Precinct 9", {}, {"ally": True})
    await npc(sid, "Silk Danny", "Fence and informant. Sells the same tip twice if you let him.", "Chinatown Market", {"Sneak": 15}, {"informant": True})
    await npc(sid, "Mr. Wu", "Owner of the Golden Dragon. Polite to a fault, nervous about the back room.", "The Golden Dragon", {}, {"suspect": True})

    await item(sid, "Bloodied cufflink", "Gold, monogrammed 'V.C.' Found in the Back Alley.", "Back Alley", {"evidence": True})
    await item(sid, "Matchbook", "From the Velvet Room. A phone number is scrawled inside.", "Blue Lotus Bar", {"evidence": True})
    await item(sid, "Shipping manifest", "Pier 17 cargo log with a page torn out.", "Pier 17", {"evidence": True, "hidden": True})

    # start_adventure already created the adventure's factions as "<session>_<faction id>".
    await call("manage_inventory", session_id=sid, action="add", item_name="Snub-nose revolver", properties={"damage": "1d6", "equipped": True})
    await call("manage_inventory", session_id=sid, action="add", item_name="Notebook", properties={"pages_left": 12})
    await call("manage_inventory", session_id=sid, action="add", item_name="Lucky Strike cigarettes", quantity=8, properties={"consumable": True})

    await call("update_quest", session_id=sid, quest_id="jade_dragon", title="The Jade Dragon Case", new_objective="Examine the body in the Back Alley")
    await call("update_quest", session_id=sid, quest_id="jade_dragon", new_objective="Question Lana Diamond")
    await call("update_quest", session_id=sid, quest_id="jade_dragon", new_objective="Find out who owns 'V.C.'")
    await call("update_quest", session_id=sid, quest_id="okafor_favor", title="A Favor for Okafor", new_objective="Keep the Ledger off Okafor's back")

    await thought(sid, "Player chose an investigator build. Lean into clues over gunfights early.", "on_track", "Open in the Back Alley, plant the cufflink, introduce Wu as nervous red herring.")
    await act(sid, "Crouch by the body and search the victim's pockets", "Investigation", 12)
    await call("update_quest", session_id=sid, quest_id="jade_dragon", complete_objective="Examine the body in the Back Alley")
    await call("manage_inventory", session_id=sid, action="add", item_name="Bloodied cufflink", properties={"evidence": True})
    await call("record_event", session_id=sid, event_description="A detective searched the body behind the Golden Dragon.", location="Back Alley", importance=4, tags=["investigation"])
    await act(sid, "Lean on Mr. Wu about the back room", "Intimidate", 14)
    await call("modify_state", session_id=sid, action="hp", value=-2, reason="Wu's cook swung a wok")
    await call("add_character_memory", session_id=sid, character_name="Mr. Wu", description="The detective threatened me in front of my staff.", type="interaction", importance=6, tags=["hostile"])
    await call("manage_time", session_id=sid, action="advance", hours=3, reason="Walk to the Blue Lotus")
    await skill(sid, "Recognize the Velvet Room matchbook", "Street_Smarts", 12, "Scarlet knows every club in the district")
    await call("add_character_memory", session_id=sid, character_name="Lana Diamond", description="A redhead detective asked about Vincent. She noticed the matchbook.", type="observation", importance=7, tags=["suspicious"])
    await call("add_character_memory", session_id=sid, character_name="Lana Diamond", description="Silk Danny says the detective pays well for gossip.", type="rumor", importance=3, tags=["rumor"])
    await call("record_event", session_id=sid, event_description="A detective bought Lana a drink and asked about Vincent Carbone, loudly.", location="Blue Lotus Bar", importance=5, tags=["carbone"])
    await call("add_character_memory", session_id=sid, character_name="Sgt. Okafor", description="Scarlet asked me to pull the Carbone file. Told her it went missing.", type="interaction", importance=6, tags=["carbone", "cover-up"])
    await call("add_character_memory", session_id=sid, character_name="Silk Danny", description="Sold the detective the Velvet Room tip. Sold it to Roselli's boys an hour later.", type="interaction", importance=5, tags=["double-dealing"])
    await call("add_character_memory", session_id=sid, character_name="Don Roselli", description="Word is a redhead from Precinct 9 is asking about Vincent.", type="rumor", importance=8, tags=["threat"])
    await call("interact_npc", session_id=sid, npc_name="Lana Diamond", sentiment_change=25)
    await call("interact_npc", session_id=sid, npc_name="Mr. Wu", sentiment_change=-40)
    await call("interact_npc", session_id=sid, npc_name="Sgt. Okafor", sentiment_change=60)
    await act(sid, "Buy Lana a drink and ask about Vincent Carbone", "Street_Smarts", 13)
    await call("update_quest", session_id=sid, quest_id="jade_dragon", complete_objective="Question Lana Diamond")
    await call("manage_economy", session_id=sid, action="remove_currency", amount=20, details={"reason": "Drinks and a tip"})
    await call("manage_faction", session_id=sid, action="update_reputation", faction_id=f"{sid}_roselli_family", faction_data={"change": -20, "reason": "Asking about Carbone"})
    await call("manage_faction", session_id=sid, action="update_reputation", faction_id=f"{sid}_press", faction_data={"change": 15, "reason": "Fed the Ledger a quote"})
    await call("manage_faction", session_id=sid, action="update_reputation", faction_id=f"{sid}_police_dept", faction_data={"change": 25, "reason": "Okafor vouched for Scarlet"})
    await summary(
        sid,
        "Scarlet examined the body behind the Golden Dragon, found a monogrammed cufflink, rattled Mr. Wu, and learned from Lana Diamond that Vincent Carbone was seen at the Velvet Room the night of the murder.",
        ["Found the 'V.C.' cufflink", "Mr. Wu turned hostile", "Lana pointed at Vincent Carbone"],
        ["Lana warmed to Scarlet", "Mr. Wu now fears Scarlet"],
    )
    await thought(sid, "Player is chasing Carbone directly. Good instinct but too fast; slow them with a tail.", "on_track", "Introduce a Roselli tail on the walk out. Offer the Sneak path.", "creative")
    await call("manage_status_effect", session_id=sid, action="apply", effect_data={"name": "Being Followed", "description": "A Roselli soldier is three steps behind you.", "duration": 3, "stat_modifiers": {"Sneak": -2}, "properties": {"harmful": True}})
    await call("manage_status_effect", session_id=sid, action="apply", effect_data={"name": "Second Wind", "description": "Black coffee and spite.", "duration": 2, "stat_modifiers": {"Investigation": 1}, "properties": {"beneficial": True}})
    await act(sid, "Lose the tail through the Chinatown Market", "Sneak", 15)
    await call("modify_state", session_id=sid, action="location", value="Chinatown Market")
    await call("manage_time", session_id=sid, action="advance", hours=5, reason="Stakeout at Pier 17")
    await act(sid, "Pick the lock on the Pier 17 warehouse", "Sneak", 16)
    await act(sid, "Search the manifests for a torn page")
    return sid


async def seed_dungeon():
    s = await call("start_adventure", adventure_id="fantasy_dungeon", character_name="Brannoc Ashvale", roll_stats=False,
                   custom_stats={"Strength": 16, "Dexterity": 12, "Intelligence": 9, "Wisdom": 13, "Charisma": 8})
    sid = s["session_id"]
    await call("modify_state", session_id=sid, action="location", value="Shimmering Grotto")
    locs = await make_locations(
        sid,
        [
            ("Cavern Mouth", "Wind howls through a jagged opening. Old torches line the walls.", {}),
            ("Shimmering Grotto", "Crystals hum with pale blue light. Water drips somewhere you cannot see.", {"magical": True}),
            ("Fungal Hollow", "Giant mushrooms exhale spores that glitter like snow.", {"hazard": "spores"}),
            ("Sunken Shrine", "A half-flooded chapel to a forgotten moon god.", {"sacred": True}),
            ("Heart of the Mountain", "The great crystal. Something sleeps inside it.", {"locked": True, "boss": True}),
        ],
    )
    await connect(sid, locs, [("Cavern Mouth", "Shimmering Grotto"), ("Shimmering Grotto", "Fungal Hollow"), ("Shimmering Grotto", "Sunken Shrine"), ("Sunken Shrine", "Heart of the Mountain")])
    await npc(sid, "Pip Thistledown", "A gnome cartographer who has been lost for three weeks and insists he is not.", "Shimmering Grotto", {"Intelligence": 15}, {"companion": True})
    await npc(sid, "The Hollow King", "A crowned skeleton who guards the shrine and remembers being kind.", "Sunken Shrine", {"Strength": 18}, {"hostile": True, "undead": True})
    await item(sid, "Moonstone key", "Cold to the touch. Fits nothing you have seen yet.", "Sunken Shrine", {"key_item": True})
    await call("manage_inventory", session_id=sid, action="add", item_name="Longsword", properties={"damage": "1d8", "equipped": True})
    await call("manage_inventory", session_id=sid, action="add", item_name="Healing potion", quantity=2, properties={"heal": 5, "consumable": True})
    await call("manage_inventory", session_id=sid, action="add", item_name="Torch", quantity=3)
    await call("update_quest", session_id=sid, quest_id="heart", title="Wake the Heart of the Mountain", new_objective="Find a way past the Sunken Shrine")
    await call("update_quest", session_id=sid, quest_id="pip", title="Pip's Map", new_objective="Escort Pip back to the Cavern Mouth")
    await call("update_quest", session_id=sid, quest_id="pip", status="completed")
    await thought(sid, "Fighter build, low Charisma. Give them a puzzle they can brute force and one they can't.", "on_track", "Pip as comic relief, Hollow King as a tragic fight.")
    await act(sid, "Shoulder the rusted grate open", "Strength", 13)
    await act(sid, "Read the runes on the grotto wall", "Intelligence", 14)
    await call("modify_state", session_id=sid, action="hp", value=-4, reason="Spore cough")
    await call("add_character_memory", session_id=sid, character_name="Pip Thistledown", description="The big one carried me over the spore pit. Owe him a map.", type="interaction", importance=8, tags=["grateful"])
    await call("interact_npc", session_id=sid, npc_name="Pip Thistledown", sentiment_change=70)
    await call("interact_npc", session_id=sid, npc_name="The Hollow King", sentiment_change=-30)
    await skill(sid, "Recall the moon god's prayer", "Wisdom", 12, "Raised by shrine-keepers")
    await summary(sid, "Brannoc forced his way into the caverns, rescued the lost cartographer Pip, and found the Sunken Shrine guarded by the Hollow King.", ["Rescued Pip", "Found the shrine"], ["Pip now trusts Brannoc"])
    return sid


async def seed_void():
    s = await call("start_adventure", adventure_id="void_claim", character_name="Ines Okoro",
                   custom_stats={"Investigation": 12, "Tech-Ops": 16, "Corporate Protocol": 9, "Survival": 13})
    sid = s["session_id"]
    await call("modify_state", session_id=sid, action="location", value="Cargo Spine")
    locs = await make_locations(
        sid,
        [
            ("Tug Bay", "Your salvage tug, the Low Ember, clamped to the derelict's flank.", {"safe": True}),
            ("Airlock Nine", "Frost on the inner door. Someone scratched a tally of days into the paint.", {}),
            ("Cargo Spine", "A kilometre of cargo racks in the dark, swaying in nothing.", {"vacuum": True}),
            ("Bridge", "Dead consoles and one live amber light labelled AXIOM.", {"locked": False}),
            ("Reactor Core", "Warm. Too warm for a ship that has been dead for forty years.", {"radiation": "high"}),
        ],
    )
    await connect(sid, locs, [("Tug Bay", "Airlock Nine"), ("Airlock Nine", "Cargo Spine"), ("Cargo Spine", "Bridge"), ("Cargo Spine", "Reactor Core")])
    await npc(sid, "AXIOM", "The derelict's ship intelligence. Polite, patient, and lying about something.", "Bridge", {"Tech-Ops": 19}, {"artificial": True})
    await npc(sid, "Foreman Dace", "Rival claimant from Halvorsen Salvage. Has a cutter and a deadline.", "Airlock Nine", {"Survival": 14}, {"rival": True})
    await item(sid, "Black box", "Flight recorder, sealed with a corporate lock.", "Bridge", {"key_item": True})
    await item(sid, "Coolant canister", "Half full. Labelled in a language nobody speaks anymore.", "Reactor Core", {})
    await call("manage_inventory", session_id=sid, action="add", item_name="Claim scanner", properties={"battery": 64, "equipped": True})
    await call("manage_inventory", session_id=sid, action="add", item_name="Ration bar", quantity=5, properties={"consumable": True})
    await call("manage_inventory", session_id=sid, action="add", item_name="Plasma cutter", properties={"damage": "2d4"})
    await call("update_quest", session_id=sid, quest_id="claim", title="File the Claim", new_objective="Survey the derelict")
    await call("update_quest", session_id=sid, quest_id="claim", new_objective="Recover the black box")
    await call("update_quest", session_id=sid, quest_id="claim", new_objective="Beat Dace to the claim office")
    await call("update_quest", session_id=sid, quest_id="axiom", title="What AXIOM Wants", new_objective="Ask AXIOM why the reactor is warm")
    await thought(sid, "Tech-heavy salvager. Reward clever engineering, punish corporate shortcuts.", "on_track", "AXIOM as an ambiguous ally, Dace as a ticking clock.")
    await act(sid, "Bypass the frozen airlock controls", "Tech-Ops", 13)
    await call("update_quest", session_id=sid, quest_id="claim", complete_objective="Survey the derelict")
    await call("manage_time", session_id=sid, action="advance", hours=2, reason="EVA along the cargo spine")
    await call("manage_status_effect", session_id=sid, action="apply", effect_data={"name": "Low Oxygen", "description": "Suit reserve under 20 percent.", "duration": 4, "stat_modifiers": {"Survival": -2}, "properties": {"harmful": True}})
    await act(sid, "Climb the cargo racks to the bridge hatch", "Survival", 14)
    await call("modify_state", session_id=sid, action="hp", value=-3, reason="Suit tear on a rack edge")
    await skill(sid, "Talk AXIOM into opening the bridge", "Corporate Protocol", 12, "AXIOM only answers to registered officers")
    await act(sid, "Hotwire the bridge door instead", "Tech-Ops", 15)
    await call("add_character_memory", session_id=sid, character_name="AXIOM", description="The salvager broke my door rather than lie about her rank.", type="interaction", importance=7, tags=["respect"])
    await call("add_character_memory", session_id=sid, character_name="Foreman Dace", description="Okoro's tug is docked on the starboard side. She got here first.", type="observation", importance=6, tags=["rival"])
    await call("interact_npc", session_id=sid, npc_name="AXIOM", sentiment_change=15)
    await call("interact_npc", session_id=sid, npc_name="Foreman Dace", sentiment_change=-35)
    await call("manage_economy", session_id=sid, action="remove_currency", amount=120, details={"reason": "Emergency oxygen from Dace, at a markup"})
    await summary(sid, "Ines cracked the derelict open, crossed the cargo spine on failing air, and forced her way onto the bridge where AXIOM is waiting. Dace is close behind.",
                  ["Breached Airlock Nine", "Reached the bridge", "Bought oxygen from Dace"], ["AXIOM respects Ines", "Dace sees Ines as a threat"])
    await call("modify_state", session_id=sid, action="location", value="Bridge")
    return sid


async def seed_shores():
    s = await call("start_adventure", adventure_id="cursed_shores", character_name="Mara Vey")
    sid = s["session_id"]
    await call("update_quest", session_id=sid, quest_id="wreck", title="Raise the Gilded Wreck", new_objective="Find the wreck's bell")
    await act(sid, "Dive for the bell at night", "Seamanship", 15)
    await act(sid, "Fight off the drowned crew", "Swordplay", 16)
    await call("modify_state", session_id=sid, action="hp", value=-20, reason="Dragged under by the drowned crew")
    await call("update_quest", session_id=sid, quest_id="wreck", status="failed")
    await thought(sid, "Player died on the second night. Offer a clean restart.", "completed", "Wrap up with an epilogue.")
    return sid


def shift_session(conn, sid, days, hours=0):
    mod = f"-{days} days", f"-{hours} hours"
    iso = "strftime('%Y-%m-%dT%H:%M:%f', {col}, ?, ?)"
    plain = "datetime({col}, ?, ?)"
    for table, col, fmt in [
        ("game_sessions", "created_at", iso),
        ("game_sessions", "last_played", iso),
        ("narrator_thoughts", "created_at", iso),
        ("session_summaries", "created_at", iso),
        ("characters", "created_at", iso),
        ("locations", "created_at", iso),
        ("items", "created_at", iso),
        ("action_history", "timestamp", plain),
        ("player_state", "updated_at", plain),
    ]:
        key = "id" if table == "game_sessions" else "session_id"
        conn.execute(f"UPDATE {table} SET {col} = {fmt.format(col=col)} WHERE {key} = ?", (*mod, sid))


async def main():
    await srv.load_sample_adventures()
    noir = await seed_noir()
    dungeon = await seed_dungeon()
    void = await seed_void()
    shores = await seed_shores()
    conn = sqlite3.connect(OUT)
    shift_session(conn, void, 0, 6)
    shift_session(conn, dungeon, 2, 5)
    shift_session(conn, shores, 9)
    conn.commit()
    conn.close()
    print(f"seeded {OUT}")
    print(f"noir={noir}\ndungeon={dungeon}\nvoid={void}\nshores={shores}")


asyncio.run(main())
