"""Fail if the release version disagrees anywhere it is written down.

Checks pyproject.toml, the Claude Code plugin, its PyPI pin, and the .mcpb manifests
(including the fallback bundle's PyPI pin). Pass a tag to also check it:

  python scripts/check_versions.py [vX.Y.Z]
"""

import json
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = "text-adventure-handler-mcp"


def load_json(rel: str) -> dict:
    return json.loads((ROOT / rel).read_text())


def pinned_version(rel: str, mcp_config: dict) -> str | None:
    """Return X from a `text-adventure-handler-mcp==X` argument, or None if there is none."""
    prefix = f"{PACKAGE}=="
    pins = [a.removeprefix(prefix) for a in mcp_config.get("args", []) if a.startswith(prefix)]
    if len(pins) != 1:
        print(f"{rel}: expected one '{prefix}<version>' argument, found {len(pins)}")
        return None
    return pins[0]


def collect() -> dict[str, str | None]:
    with open(ROOT / "pyproject.toml", "rb") as f:
        versions: dict[str, str | None] = {
            "pyproject.toml": tomllib.load(f)["project"]["version"]
        }
    versions["plugin/.claude-plugin/plugin.json"] = load_json(
        "plugin/.claude-plugin/plugin.json"
    )["version"]
    servers = load_json("plugin/.mcp.json")["mcpServers"]
    for name, config in servers.items():
        rel = f"plugin/.mcp.json ({name} pin)"
        versions[rel] = pinned_version(rel, config)
    for rel in ("mcpb/manifest.json", "mcpb/manifest-uvx.json"):
        manifest = load_json(rel)
        versions[rel] = manifest["version"]
        if manifest["server"]["type"] != "uv":
            pin_rel = f"{rel} (PyPI pin)"
            versions[pin_rel] = pinned_version(pin_rel, manifest["server"]["mcp_config"])
    return versions


def main() -> int:
    versions = collect()
    if len(sys.argv) > 1:
        tag = sys.argv[1]
        versions[f"tag {tag}"] = tag.removeprefix("v") if tag.startswith("v") else None
    width = max(len(k) for k in versions)
    for source, version in versions.items():
        print(f"{source:<{width}}  {version}")
    if None in versions.values() or len(set(versions.values())) != 1:
        print("Versions disagree. Tags must look like vX.Y.Z.", file=sys.stderr)
        return 1
    print("All versions match.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
