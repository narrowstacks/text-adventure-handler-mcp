"""End-to-end tests through the MCP protocol using FastMCP's in-memory client."""
import json

import pytest
from fastmcp import Client

from adventure_handler import server
from adventure_handler.database import AdventureDB


@pytest.fixture
async def client(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "db", AdventureDB(tmp_path / "test.db"))
    async with Client(server.mcp) as c:
        yield c


async def test_every_tool_has_title_and_annotations(client):
    tools = await client.list_tools()
    assert len(tools) >= 25
    for tool in tools:
        assert tool.title, tool.name
        assert tool.annotations is not None, tool.name
        assert tool.annotations.open_world_hint is False, tool.name


async def test_read_only_hints(client):
    tools = {t.name: t for t in await client.list_tools()}
    assert tools["list_adventures"].annotations.read_only_hint is True
    assert tools["start_adventure"].annotations.read_only_hint is False
    assert tools["manage_character"].annotations.destructive_hint is True


async def test_lifespan_loads_bundled_adventures(client):
    result = await client.call_tool("list_adventures", {})
    assert len(result.structured_content["result"]) > 0


async def test_tool_errors_set_is_error(client):
    result = await client.call_tool(
        "continue_adventure", {"session_id": "missing"}, raise_on_error=False
    )
    assert result.is_error
    assert "missing" in result.content[0].text


async def test_session_resource_roundtrip(client):
    adventures = (await client.call_tool("list_adventures", {})).structured_content["result"]
    started = await client.call_tool("start_adventure", {"adventure_id": adventures[0]["id"]})
    session_id = started.structured_content["session_id"]

    contents = await client.read_resource(f"session://state/{session_id}")
    assert contents[0].mime_type == "application/json"
    assert json.loads(contents[0].text)["session_id"] == session_id


async def test_missing_session_resource_errors(client):
    with pytest.raises(Exception, match="not found"):
        await client.read_resource("session://state/missing")


async def test_play_prompt(client):
    prompts = {p.name for p in await client.list_prompts()}
    assert "play_adventure" in prompts
    result = await client.get_prompt("play_adventure", {"session_id": "abc"})
    text = result.messages[0].content.text
    assert "abc" in text
    assert server.NARRATOR_RULES in text


NARRATOR_RULE_PHRASES = [
    "initial_instructions first",
    "Never invent game state",
    "take_action, skill_check, or combat_round",
    "manage_* tools",
    "narrator_thought",
    "Never show it to the player",
    "recover in-story",
    "vivid and concise",
    "player's next move",
    "Never make choices for the player",
]


@pytest.mark.parametrize("phrase", NARRATOR_RULE_PHRASES)
def test_narrator_rules_cover(phrase):
    assert phrase in server.NARRATOR_RULES


async def test_server_instructions_carry_narrator_rules(client):
    assert server.NARRATOR_RULES in client.instructions
