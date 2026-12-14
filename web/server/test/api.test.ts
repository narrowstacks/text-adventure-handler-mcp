import { Database } from "bun:sqlite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rmSync } from "node:fs";
import { join } from "node:path";
import type { Server } from "bun";
import { apiRoutes } from "../api";
import { Store } from "../store";
import { makeFixture } from "./fixture";

let dir: string;
let dbPath: string;
let store: Store;
let server: Server<undefined>;
let base: string;

beforeAll(() => {
  const f = makeFixture();
  dir = f.dir;
  dbPath = f.path;
  store = new Store(dbPath);
  server = Bun.serve({ port: 0, routes: apiRoutes(store) });
  base = server.url.href.replace(/\/$/, "");
});
afterAll(() => {
  server.stop(true);
  store.stop();
  rmSync(dir, { recursive: true, force: true });
});

const get = (path: string) => fetch(base + path);

describe("read endpoints", () => {
  test("health reports the database", async () => {
    const res = await get("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok", db_path: dbPath });
  });

  test("sessions honors query params", async () => {
    const res = await get("/api/sessions?status=fallen");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = (await res.json()) as { sessions: { id: string }[]; total: number };
    expect(body.total).toBe(2);
    expect(body.sessions.map((s) => s.id)).toEqual(["sess-b"]);
  });

  test("session detail, timeline, and world", async () => {
    expect((await get("/api/sessions/sess-a")).status).toBe(200);
    const timeline = (await (await get("/api/sessions/sess-a/timeline?thoughts=1&limit=2")).json()) as { entries: unknown[] };
    expect(timeline.entries).toHaveLength(2);
    const world = (await (await get("/api/sessions/sess-a/world")).json()) as { characters: unknown[] };
    expect(world.characters).toHaveLength(2);
  });

  test("adventures", async () => {
    const list = (await (await get("/api/adventures")).json()) as unknown[];
    expect(list).toHaveLength(3);
    expect((await get("/api/adventures/noir")).status).toBe(200);
  });

  test("unknown things are 404 JSON", async () => {
    for (const path of ["/api/sessions/nope", "/api/sessions/nope/timeline", "/api/sessions/nope/world", "/api/adventures/nope", "/api/nothing"]) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(await res.json()).toHaveProperty("error");
    }
  });
});

describe("read-only guarantees", () => {
  test("no route accepts writes", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of ["/api/sessions", "/api/sessions/sess-a", "/api/adventures/noir"]) {
        const res = await fetch(base + path, { method, body: "{}" });
        expect(res.ok).toBe(false);
      }
    }
  });

  test("the connection itself refuses writes", () => {
    expect(() => store.db!.run("DELETE FROM game_sessions")).toThrow();
  });
});

describe("live updates", () => {
  test("poll bumps the version after an outside write", () => {
    store.poll();
    const before = store.version;
    expect(store.poll()).toBe(false);
    const writer = new Database(dbPath);
    writer.run("UPDATE player_state SET hp = 5 WHERE session_id = 'sess-a'");
    writer.close();
    expect(store.poll()).toBe(true);
    expect(store.version).toBe(before + 1);
  });

  test("the event stream announces new versions", async () => {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/events`, { signal: controller.signal });
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const read = async () => decoder.decode((await reader.read()).value);

    expect(await read()).toContain(`"version":${store.version}`);
    const writer = new Database(dbPath);
    writer.run("INSERT INTO action_history (session_id, action_text, dice_roll) VALUES ('sess-a', 'New move', '{}')");
    writer.close();
    store.poll();
    expect(await read()).toContain(`event: version\ndata: {"version":${store.version}}`);
    controller.abort();
  });
});

describe("missing database", () => {
  test("data routes answer 503 and health says missing, without creating the file", async () => {
    const path = join(dir, "does-not-exist.db");
    const missing = new Store(path);
    const srv = Bun.serve({ port: 0, routes: apiRoutes(missing) });
    try {
      const res = await fetch(new URL("/api/sessions", srv.url));
      expect(res.status).toBe(503);
      const health = (await (await fetch(new URL("/api/health", srv.url))).json()) as { status: string };
      expect(health.status).toBe("missing");
      expect(await Bun.file(path).exists()).toBe(false);
    } finally {
      srv.stop(true);
      missing.stop();
    }
  });

  test("the store opens the file once it appears", () => {
    const path = join(dir, "late.db");
    const late = new Store(path);
    expect(late.db).toBeNull();
    new Database(path, { create: true }).close();
    expect(late.poll()).toBe(true);
    expect(late.db).not.toBeNull();
    late.stop();
  });
});
