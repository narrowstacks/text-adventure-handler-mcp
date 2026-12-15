"""Build the Claude Desktop extension bundles (.mcpb) into dist/.

Stages the server source and a manifest into a temp directory, then runs
`mcpb validate` and `mcpb pack` (via npx, so Node.js is required). Writes:

  dist/text-adventure-handler-<version>.mcpb      uv runtime bundle
  dist/text-adventure-handler.mcpb                same file, fixed name for releases/latest links
  dist/text-adventure-handler-uvx-<version>.mcpb  fallback that runs the user's uvx from PyPI

Usage: python scripts/build_mcpb.py [--out-dir DIR]
"""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MCPB_DIR = ROOT / "mcpb"
MCPB_CLI = "@anthropic-ai/mcpb@2.1.2"
NAME = "text-adventure-handler"

# Files copied into each bundle, relative to the repo root.
STAGED_FILES = ["pyproject.toml", "uv.lock", "README.md", "LICENSE"]
PACKAGE_DIR = "src/adventure_handler"


def project_version() -> str:
    with open(ROOT / "pyproject.toml", "rb") as f:
        return tomllib.load(f)["project"]["version"]


def npx() -> str:
    path = shutil.which("npx")
    if path is None:
        sys.exit("npx not found: install Node.js to build .mcpb bundles")
    return path


def stage(manifest_name: str, stage_dir: Path, version: str) -> None:
    manifest = json.loads((MCPB_DIR / manifest_name).read_text())
    if manifest["version"] != version:
        sys.exit(
            f"mcpb/{manifest_name} has version {manifest['version']}, pyproject has {version}. "
            "Run scripts/check_versions.py."
        )
    shutil.copytree(
        ROOT / PACKAGE_DIR,
        stage_dir / PACKAGE_DIR,
        ignore=shutil.ignore_patterns("__pycache__", "*.pyc"),
    )
    for name in STAGED_FILES:
        shutil.copy2(ROOT / name, stage_dir / name)
    shutil.copy2(MCPB_DIR / "icon.png", stage_dir / "icon.png")
    (stage_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


def build(manifest_name: str, output: Path, version: str) -> None:
    with tempfile.TemporaryDirectory(prefix="mcpb-stage-") as tmp:
        stage_dir = Path(tmp)
        stage(manifest_name, stage_dir, version)
        subprocess.run([npx(), "-y", MCPB_CLI, "validate", str(stage_dir / "manifest.json")],
                       check=True)
        subprocess.run([npx(), "-y", MCPB_CLI, "pack", str(stage_dir), str(output)], check=True)
    print(f"built {output}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out-dir", type=Path, default=ROOT / "dist")
    args = parser.parse_args()

    version = project_version()
    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    versioned = out_dir / f"{NAME}-{version}.mcpb"
    build("manifest.json", versioned, version)
    shutil.copy2(versioned, out_dir / f"{NAME}.mcpb")
    build("manifest-uvx.json", out_dir / f"{NAME}-uvx-{version}.mcpb", version)


if __name__ == "__main__":
    main()
