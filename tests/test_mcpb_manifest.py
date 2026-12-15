"""The .mcpb manifests must describe the server as it is. Fast, no Node needed."""
import json
from pathlib import Path

import pytest
from fastmcp import Client

from adventure_handler import server
from adventure_handler.database import AdventureDB

MCPB_DIR = Path(__file__).resolve().parent.parent / "mcpb"
MANIFESTS = ["manifest.json", "manifest-uvx.json"]


def load(name: str) -> dict:
    return json.loads((MCPB_DIR / name).read_text())


@pytest.fixture
async def client(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "db", AdventureDB(tmp_path / "test.db"))
    async with Client(server.mcp) as c:
        yield c


@pytest.mark.parametrize("name", MANIFESTS)
async def test_manifest_lists_every_server_tool(client, name):
    server_tools = {t.name for t in await client.list_tools()}
    assert {t["name"] for t in load(name)["tools"]} == server_tools


@pytest.mark.parametrize("name", MANIFESTS)
async def test_manifest_prompts_exist_on_server(client, name):
    server_prompts = {p.name: p for p in await client.list_prompts()}
    for prompt in load(name)["prompts"]:
        assert prompt["name"] in server_prompts
        server_args = {a.name for a in server_prompts[prompt["name"]].arguments or []}
        assert set(prompt["arguments"]) == server_args


def test_fallback_matches_main_manifest():
    main, fallback = load("manifest.json"), load("manifest-uvx.json")
    for key in ("name", "version", "tools", "prompts", "user_config", "icon"):
        assert fallback[key] == main[key], key
    assert "uv" in fallback["description"]
