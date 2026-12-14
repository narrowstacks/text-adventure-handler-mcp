import { Database } from "bun:sqlite";
import { statSync } from "node:fs";

/**
 * Read-only handle on the MCP server's SQLite file. The MCP server is the only
 * writer; this process never opens the file for writing, and it never creates
 * the file if it is missing.
 *
 * `version` increases every time another process commits to the database, so
 * the UI can refetch. Detection uses `PRAGMA data_version`, plus the file's
 * stat as a fallback for bind mounts where SQLite locking is unreliable and
 * for the file being created or replaced.
 */
export class Store {
  readonly path: string;
  version = 1;
  private conn: Database | null = null;
  private dataVersion = -1;
  private fileSig = "";
  private timer: ReturnType<typeof setInterval> | null = null;
  private listeners = new Set<(version: number) => void>();
  lastError: string | null = null;

  constructor(path: string) {
    this.path = path;
    this.fileSig = this.signature();
  }

  /** The open connection, or null when the file does not exist or cannot be opened. */
  get db(): Database | null {
    if (this.conn) return this.conn;
    if (!this.fileSig) {
      this.lastError = "Database file not found";
      return null;
    }
    try {
      this.conn = new Database(this.path, { readonly: true, strict: true });
      this.conn.run("PRAGMA query_only = ON");
      this.dataVersion = this.readDataVersion();
      this.lastError = null;
    } catch (error) {
      this.conn = null;
      this.lastError = error instanceof Error ? error.message : String(error);
    }
    return this.conn;
  }

  /** Check for outside writes once. Returns true when the version was bumped. */
  poll(): boolean {
    const sig = this.signature();
    let changed = false;
    if (sig !== this.fileSig) {
      const replaced = sig.split(":")[0] !== this.fileSig.split(":")[0];
      this.fileSig = sig;
      if (replaced || !sig) this.close();
      changed = true;
    }
    if (this.conn) {
      const dv = this.readDataVersion();
      if (dv !== this.dataVersion) {
        this.dataVersion = dv;
        changed = true;
      }
    }
    if (changed) {
      this.version += 1;
      for (const fn of this.listeners) fn(this.version);
    }
    return changed;
  }

  watch(intervalMs: number) {
    this.timer ??= setInterval(() => this.poll(), intervalMs);
  }

  subscribe(fn: (version: number) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  close() {
    this.conn?.close();
    this.conn = null;
    this.dataVersion = -1;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.close();
  }

  private readDataVersion(): number {
    try {
      const row = this.conn?.query("PRAGMA data_version").get() as { data_version: number } | null;
      return row?.data_version ?? -1;
    } catch {
      return -1;
    }
  }

  private signature(): string {
    try {
      const s = statSync(this.path);
      return `${s.ino}:${s.size}:${s.mtimeMs}`;
    } catch {
      return "";
    }
  }
}
