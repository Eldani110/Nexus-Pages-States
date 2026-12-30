import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

function tryEnsureWritablePath(candidate: string): string | null {
  try {
    const dir = path.dirname(candidate);
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return candidate;
  } catch {
    return null;
  }
}

function resolveDbPath(): string {
  if (process.env.DB_PATH) {
    const custom = tryEnsureWritablePath(process.env.DB_PATH);
    if (custom) return custom;
    console.warn(
      `[Nexus Pages & States] DB_PATH "${process.env.DB_PATH}" is not writable; falling back to local ./data/states.db`
    );
  }
  // Prefer /data/states.db when /data is writable (Docker container), otherwise ./data/states.db
  if (fs.existsSync('/data')) {
    const dockerPath = tryEnsureWritablePath('/data/states.db');
    if (dockerPath) return dockerPath;
  }
  const localPath = path.resolve(process.cwd(), 'data', 'states.db');
  fs.mkdirSync(path.dirname(localPath), { recursive: true });
  return localPath;
}

let dbInstance: Database.Database | null = null;
let resolvedPath: string | null = null;

export function getDbPath(): string {
  if (!resolvedPath) {
    resolvedPath = resolveDbPath();
  }
  return resolvedPath;
}

export const DB_FILE_PATH = getDbPath();

export function getDb(): Database.Database {
  if (!dbInstance) {
    dbInstance = new Database(getDbPath());
    dbInstance.pragma('journal_mode = WAL');
    dbInstance.pragma('foreign_keys = ON');
    dbInstance.pragma('synchronous = NORMAL');
    dbInstance.pragma('busy_timeout = 5000');
  }
  return dbInstance;
}

export const db: Database.Database = new Proxy({} as Database.Database, {
  get(_target, prop, receiver) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, receiver);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export function initDatabase(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS workspaces (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      owner_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workspace_members (
      workspace_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'owner',
      created_at TEXT NOT NULL,
      PRIMARY KEY (workspace_id, user_id),
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL UNIQUE,
      scoped_page_ids TEXT,
      last_used_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL,
      revoked_at TEXT,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      parent_id TEXT,
      slug TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('hub', 'doc', 'board')),
      title TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      content_markdown TEXT NOT NULL DEFAULT '',
      board_config TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(workspace_id, slug),
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (parent_id) REFERENCES pages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS board_sessions (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      board_id TEXT NOT NULL,
      title TEXT NOT NULL,
      date TEXT NOT NULL,
      area TEXT NOT NULL DEFAULT '',
      external_run_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      sequence_num INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (board_id) REFERENCES pages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS board_items (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      board_id TEXT NOT NULL,
      session_id TEXT,
      title TEXT NOT NULL,
      normalized_title TEXT NOT NULL,
      status_id TEXT NOT NULL,
      fields_json TEXT NOT NULL DEFAULT '{}',
      body_markdown TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
      FOREIGN KEY (board_id) REFERENCES pages(id) ON DELETE CASCADE,
      FOREIGN KEY (session_id) REFERENCES board_sessions(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_pages_workspace_parent ON pages(workspace_id, parent_id, sort_order);
    CREATE INDEX IF NOT EXISTS idx_sessions_board_date ON board_sessions(board_id, date DESC, sequence_num DESC);
    CREATE INDEX IF NOT EXISTS idx_items_board_status ON board_items(board_id, status_id);
    CREATE INDEX IF NOT EXISTS idx_items_board_session ON board_items(board_id, session_id);
    CREATE INDEX IF NOT EXISTS idx_items_board_created ON board_items(board_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_items_norm_title ON board_items(board_id, normalized_title);
    CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
  `);
}
