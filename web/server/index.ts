import { homedir } from "node:os";
import { join, resolve } from "node:path";
import index from "../src/index.html";
import { apiRoutes } from "./api";
import { Store } from "./store";

const expand = (p: string) => (p.startsWith("~") ? join(homedir(), p.slice(1)) : resolve(p));

const dbPath = expand(
  process.env.DB_PATH ??
    process.env.ADVENTURE_DB_PATH ??
    join(homedir(), ".text-adventure-handler", "adventure_handler.db"),
);
const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST ?? "127.0.0.1";
const pollMs = Number(process.env.LIVE_POLL_MS ?? 500);

const store = new Store(dbPath);
store.watch(pollMs);

const server = Bun.serve({
  port,
  hostname,
  idleTimeout: 60, // SSE keepalives arrive every 15s
  development: process.env.NODE_ENV !== "production" && { hmr: true, console: true },
  routes: {
    ...apiRoutes(store),
    "/*": index,
  },
});

console.log(`Adventure Journal on ${server.url} (reading ${dbPath}${store.db ? "" : ", not found yet"})`);
