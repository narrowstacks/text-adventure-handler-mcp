"""Smoke test the built .mcpb bundles the way Claude Desktop runs them.

Each bundle is unzipped, and its manifest's mcp_config command is run with ${__dirname}
and ${user_config.db_path} filled in (the db path left empty, as a fresh install has it)
and HOME pointed at a temp directory. The test then speaks newline-delimited JSON-RPC
over stdio and plays the first moves of a game.

The uvx fallback bundle normally installs text-adventure-handler-mcp==<version> from
PyPI, which does not exist until the release is published. The test builds a wheel from
this checkout and swaps it in as the `--from` value, so it tests this code with the
bundle's real command line.

Marked `mcpb` and excluded from a plain `pytest` run. Run it with:

    python scripts/build_mcpb.py && MCPB_DIST=dist uv run pytest -m mcpb

Without MCPB_DIST it builds the bundles itself, and skips if npx or uv is missing. With
MCPB_DIST set (as in CI), missing tools or bundles fail instead of skipping.
"""
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import tomllib
import zipfile
from pathlib import Path

import pytest

pytestmark = pytest.mark.mcpb

ROOT = Path(__file__).resolve().parent.parent
PACKAGE = "text-adventure-handler-mcp"
VERSION = tomllib.loads((ROOT / "pyproject.toml").read_text())["project"]["version"]
BUNDLES = {
    "uv": f"text-adventure-handler-{VERSION}.mcpb",
    "uvx": f"text-adventure-handler-uvx-{VERSION}.mcpb",
}
# The first request waits for uv to install Python and the dependencies.
STARTUP_TIMEOUT = 300
REQUEST_TIMEOUT = 60


def _need(tool: str, required: bool) -> None:
    if shutil.which(tool) is None:
        message = f"{tool} not found"
        if required:
            pytest.fail(message)
        pytest.skip(message)


@pytest.fixture(scope="module")
def dist_dir(tmp_path_factory) -> Path:
    given = os.environ.get("MCPB_DIST")
    _need("uv", required=bool(given))
    if given:
        return Path(given).resolve()
    _need("npx", required=False)
    out = tmp_path_factory.mktemp("mcpb-dist")
    subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "build_mcpb.py"), "--out-dir", str(out)],
        check=True,
    )
    return out


@pytest.fixture(scope="module")
def local_wheel(tmp_path_factory) -> Path:
    out = tmp_path_factory.mktemp("wheel")
    subprocess.run(
        ["uv", "build", "--wheel", "--out-dir", str(out), str(ROOT)],
        check=True,
        capture_output=True,
    )
    (wheel,) = out.glob("*.whl")
    return wheel


def _uv_dirs() -> dict[str, str]:
    """Keep uv's cache and Python installs where they are when HOME moves."""
    env = {}
    for var, cmd in (("UV_CACHE_DIR", ["cache", "dir"]), ("UV_PYTHON_INSTALL_DIR", ["python", "dir"])):
        env[var] = os.environ.get(var) or subprocess.run(
            ["uv", *cmd], check=True, capture_output=True, text=True
        ).stdout.strip()
    return env


class StdioServer:
    """Minimal newline-delimited JSON-RPC client over a subprocess's stdio."""

    def __init__(self, argv: list[str], env: dict[str, str], stderr_path: Path):
        self._stderr = open(stderr_path, "w")  # noqa: SIM115 (closed in close())
        self._stderr_path = stderr_path
        self.proc = subprocess.Popen(
            argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=self._stderr,
            env=env, text=True, encoding="utf-8",
        )
        self._lines: queue.Queue[str | None] = queue.Queue()
        threading.Thread(target=self._read, daemon=True).start()
        self._next_id = 0

    def _read(self) -> None:
        for line in self.proc.stdout:
            self._lines.put(line)
        self._lines.put(None)

    def _send(self, message: dict) -> None:
        self.proc.stdin.write(json.dumps(message) + "\n")
        self.proc.stdin.flush()

    def notify(self, method: str, params: dict | None = None) -> None:
        self._send({"jsonrpc": "2.0", "method": method, "params": params or {}})

    def request(self, method: str, params: dict | None = None, timeout: float = REQUEST_TIMEOUT):
        self._next_id += 1
        request_id = self._next_id
        self._send({"jsonrpc": "2.0", "id": request_id, "method": method, "params": params or {}})
        while True:
            try:
                line = self._lines.get(timeout=timeout)
            except queue.Empty:
                pytest.fail(f"no response to {method} in {timeout}s\n{self.stderr()}")
            if line is None:
                pytest.fail(f"server exited during {method}\n{self.stderr()}")
            message = json.loads(line)
            if message.get("id") != request_id:
                continue  # a notification or log message
            assert "error" not in message, f"{method}: {message['error']}"
            return message["result"]

    def stderr(self) -> str:
        self._stderr.flush()
        return self._stderr_path.read_text()[-4000:]

    def close(self) -> None:
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        self._stderr.close()


def _command(manifest: dict, bundle_dir: Path) -> tuple[list[str], dict[str, str]]:
    def fill(value: str) -> str:
        return value.replace("${__dirname}", str(bundle_dir)).replace(
            "${user_config.db_path}", ""
        )

    config = manifest["server"]["mcp_config"]
    argv = [fill(config["command"]), *(fill(a) for a in config.get("args", []))]
    return argv, {k: fill(v) for k, v in config.get("env", {}).items()}


def _list_all(server: StdioServer, method: str, key: str) -> list[dict]:
    items, cursor = [], None
    while True:
        result = server.request(method, {"cursor": cursor} if cursor else {})
        items += result[key]
        cursor = result.get("nextCursor")
        if not cursor:
            return items


@pytest.mark.parametrize("kind", list(BUNDLES))
def test_bundle_serves_and_plays(kind, dist_dir, local_wheel, tmp_path):
    bundle = dist_dir / BUNDLES[kind]
    assert bundle.is_file(), f"{bundle} not built"
    bundle_dir = tmp_path / "bundle"
    with zipfile.ZipFile(bundle) as z:
        z.extractall(bundle_dir)
    manifest = json.loads((bundle_dir / "manifest.json").read_text())

    argv, manifest_env = _command(manifest, bundle_dir)
    if kind == "uvx":
        # Swap the PyPI pin for the wheel built from this checkout (see module docstring).
        pin = f"{PACKAGE}=={VERSION}"
        assert pin in argv, argv
        argv[argv.index(pin)] = str(local_wheel)

    home = tmp_path / "home"
    home.mkdir()
    env = {
        k: v for k, v in os.environ.items()
        if k not in ("VIRTUAL_ENV", "UV_PROJECT_ENVIRONMENT", "ADVENTURE_DB_PATH")
    }
    env.update(_uv_dirs())
    env.update(HOME=str(home), USERPROFILE=str(home), **manifest_env)

    server = StdioServer(argv, env, tmp_path / "stderr.log")
    try:
        init = server.request(
            "initialize",
            {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "mcpb-smoke-test", "version": "0"},
            },
            timeout=STARTUP_TIMEOUT,
        )
        assert init["serverInfo"]["version"] == VERSION
        server.notify("notifications/initialized")

        tools = {t["name"] for t in _list_all(server, "tools/list", "tools")}
        assert tools == {t["name"] for t in manifest["tools"]}
        prompts = {p["name"] for p in _list_all(server, "prompts/list", "prompts")}
        assert "play_adventure" in prompts

        listed = server.request("tools/call", {"name": "list_adventures", "arguments": {}})
        assert not listed.get("isError"), listed
        started = server.request(
            "tools/call",
            {
                "name": "start_adventure",
                "arguments": {
                    "adventure_id": "noir_detective",
                    "character_name": "Test",
                    "roll_stats": True,
                },
            },
        )
        assert not started.get("isError"), started
    finally:
        server.close()

    assert (home / ".text-adventure-handler" / "adventure_handler.db").is_file()
