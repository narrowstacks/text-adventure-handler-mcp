"""AI Adventure Handler MCP Server."""
from importlib.metadata import PackageNotFoundError, version

try:
    __version__ = version("text-adventure-handler-mcp")
except PackageNotFoundError:
    __version__ = "0.0.0"

__all__ = ["load_sample_adventures", "mcp"]


def __getattr__(name: str):
    # Import the server lazily: it creates the AdventureDB on import, and `python -m
    # adventure_handler` imports this package before __main__ can apply --db-path.
    if name in __all__:
        from . import server

        return getattr(server, name)
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
