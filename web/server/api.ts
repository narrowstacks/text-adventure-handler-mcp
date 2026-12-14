import type { Database } from "bun:sqlite";
import type { Health } from "../shared/types";
import {
  getAdventure,
  getOverview,
  getSession,
  getTimeline,
  getWorld,
  listAdventures,
  listSessions,
} from "./queries";
import type { Store } from "./store";

const HEADERS = { "Cache-Control": "no-store" };
const noop = () => {};
const query = (req: Request) => new URL(req.url).searchParams;

const ok = (data: unknown) => Response.json(data, { headers: HEADERS });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error, ...extra }, { status, headers: HEADERS });

// Bun fills `params` from the route pattern; every parameterized route here uses `:id`.
type Req = Request & { params: { id: string } };
type Handler = (req: Req, db: Database) => Response;

/**
 * All API routes. Every route is a GET: the MCP server is the only writer and
 * the UI must never change game state behind the narrator's back.
 */
export function apiRoutes(store: Store) {
  const withDb = (handler: Handler) => ({
    GET: (req: Request) => {
      const db = store.db;
      if (!db) {
        return fail(503, "Database unavailable", { db_path: store.path, detail: store.lastError });
      }
      try {
        return handler(req as Req, db);
      } catch (error) {
        console.error(error);
        return fail(500, error instanceof Error ? error.message : "Unexpected error");
      }
    },
  });

  return {
    "/api/health": {
      GET: () => {
        const db = store.db;
        const body: Health = db
          ? { status: "ok", db_path: store.path, version: store.version }
          : {
              status: store.lastError === "Database file not found" ? "missing" : "error",
              db_path: store.path,
              message: store.lastError ?? undefined,
              version: store.version,
            };
        return ok(body);
      },
    },

    "/api/overview": withDb((_req, db) => ok(getOverview(db))),

    "/api/sessions": withDb((req, db) => {
      const p = query(req);
      return ok(
        listSessions(db, {
          q: p.get("q") ?? undefined,
          adventure: p.get("adventure") ?? undefined,
          status: p.get("status") ?? undefined,
          sort: p.get("sort") ?? undefined,
        }),
      );
    }),

    "/api/sessions/:id": withDb((req, db) => {
      const session = getSession(db, req.params.id);
      return session ? ok(session) : fail(404, "Session not found");
    }),

    "/api/sessions/:id/timeline": withDb((req, db) => {
      if (!getSession(db, req.params.id)) return fail(404, "Session not found");
      const p = query(req);
      const limit = Number(p.get("limit") ?? "");
      return ok(
        getTimeline(db, req.params.id, {
          thoughts: p.get("thoughts") === "1",
          limit: Number.isFinite(limit) && limit > 0 ? limit : undefined,
        }),
      );
    }),

    "/api/sessions/:id/world": withDb((req, db) => {
      const world = getWorld(db, req.params.id);
      return world ? ok(world) : fail(404, "Session not found");
    }),

    "/api/adventures": withDb((_req, db) => ok(listAdventures(db))),

    "/api/adventures/:id": withDb((req, db) => {
      const adventure = getAdventure(db, req.params.id);
      return adventure ? ok(adventure) : fail(404, "Adventure not found");
    }),

    "/api/events": {
      GET: (req: Request) => events(store, req),
    },

    "/api/*": () => fail(404, "Not found"),
  };
}

/** Server-sent events: one `version` message per database change, plus keepalives. */
function events(store: Store, req: Request): Response {
  const encoder = new TextEncoder();
  let cleanup: () => void = noop;
  const stream = new ReadableStream({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      send(`retry: 2000\nevent: version\ndata: ${JSON.stringify({ version: store.version })}\n\n`);
      const unsubscribe = store.subscribe((version) =>
        send(`event: version\ndata: ${JSON.stringify({ version })}\n\n`),
      );
      const keepalive = setInterval(() => send(": keepalive\n\n"), 15_000);
      cleanup = () => {
        unsubscribe();
        clearInterval(keepalive);
      };
      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      Connection: "keep-alive",
    },
  });
}
