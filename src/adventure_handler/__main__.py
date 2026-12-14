"""Entry point for running the MCP server via uvx or command line."""
import argparse
import logging
import os
import sys


def main() -> None:
    """Parse CLI flags and run the adventure handler MCP server."""
    parser = argparse.ArgumentParser(prog="text-adventure-handler-mcp")
    parser.add_argument("--db-path", help="SQLite database path (default: ~/.text-adventure-handler/)")
    parser.add_argument(
        "--transport",
        choices=["stdio", "http"],
        default="stdio",
        help="stdio for local clients (default), http for Streamable HTTP",
    )
    parser.add_argument("--host", default="127.0.0.1", help="HTTP bind host")
    parser.add_argument("--port", type=int, default=8000, help="HTTP port")
    parser.add_argument("--log-level", default="INFO", help="Log level (logs go to stderr)")
    args = parser.parse_args()

    # Logs must go to stderr: stdout is the JSON-RPC channel on the stdio transport.
    logging.basicConfig(stream=sys.stderr, level=args.log_level.upper())

    # The DB path must be set before importing server, which creates the AdventureDB.
    if args.db_path:
        os.environ["ADVENTURE_DB_PATH"] = args.db_path

    from .server import mcp

    if args.transport == "http":
        mcp.run(transport="http", host=args.host, port=args.port)
    else:
        mcp.run(transport="stdio", show_banner=False)


if __name__ == "__main__":
    main()
