import { DB_FILE_PATH, db, initDatabase } from '../db.js';
import type { BoardConfig, PageType } from '../../shared/types.js';
import type {
  DataStore,
  StoredApiKey,
  StoredItem,
  StoredMembership,
  StoredPage,
  StoredSession,
  StoredUser,
  StoredWorkspace,
} from './types.js';

interface PageRow {
  id: string;
  workspace_id: string;
  parent_id: string | null;
  slug: string;
  type: PageType;
  title: string;
  icon: string;
  sort_order: number;
  content_markdown: string;
  board_config: string | null;
  created_at: string;
  updated_at: string;
}

interface SessionRow {
  id: string;
  workspace_id: string;
  board_id: string;
  title: string;
  date: string;
  area: string;
  external_run_id: string | null;
  notes: string;
  sequence_num: number;
  created_at: string;
  updated_at: string;
}

interface ItemRow {
  id: string;
  workspace_id: string;
  board_id: string;
  session_id: string | null;
  title: string;
  normalized_title: string;
  status_id: string;
  fields_json: string;
  body_markdown: string;
  rejection_reason: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

function mapPageRow(row: PageRow): StoredPage {
  let boardConfig: BoardConfig | null = null;
  if (row.board_config) {
    try {
      boardConfig = JSON.parse(row.board_config) as BoardConfig;
    } catch {
      boardConfig = null;
    }
  }
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    parentId: row.parent_id,
    slug: row.slug,
    type: row.type,
    title: row.title,
    icon: row.icon,
    sortOrder: row.sort_order,
    contentMarkdown: row.content_markdown,
    boardConfig,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSessionRow(r: SessionRow): StoredSession {
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    boardId: r.board_id,
    title: r.title,
    date: r.date,
    area: r.area,
    externalRunId: r.external_run_id,
    notes: r.notes,
    sequenceNum: r.sequence_num,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapItemRow(r: ItemRow): StoredItem {
  let fields: Record<string, unknown> = {};
  try {
    fields = JSON.parse(r.fields_json || '{}') as Record<string, unknown>;
  } catch {
    fields = {};
  }
  return {
    id: r.id,
    workspaceId: r.workspace_id,
    boardId: r.board_id,
    sessionId: r.session_id,
    title: r.title,
    normalizedTitle: r.normalized_title,
    statusId: r.status_id,
    fields,
    bodyMarkdown: r.body_markdown,
    rejectionReason: r.rejection_reason,
    sortOrder: r.sort_order,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class SqliteStore implements DataStore {
  readonly provider = 'sqlite' as const;
  readonly targetInfo = `sqlite:${DB_FILE_PATH}`;

  async init(): Promise<void> {
    initDatabase();
  }

  async healthCheck(): Promise<void> {
    db.prepare('SELECT 1').get();
  }

  // --- Users ---
  async countUsers(): Promise<number> {
    const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    return row.cnt;
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    const row = db
      .prepare('SELECT id, email, name, password_hash as passwordHash, role, created_at as createdAt FROM users WHERE email = ?')
      .get(email) as StoredUser | undefined;
    return row ?? null;
  }

  async getUserById(id: string): Promise<StoredUser | null> {
    const row = db
      .prepare('SELECT id, email, name, password_hash as passwordHash, role, created_at as createdAt FROM users WHERE id = ?')
      .get(id) as StoredUser | undefined;
    return row ?? null;
  }

  async listUsers(): Promise<StoredUser[]> {
    return db
      .prepare('SELECT id, email, name, password_hash as passwordHash, role, created_at as createdAt FROM users ORDER BY created_at ASC')
      .all() as StoredUser[];
  }

  async createUser(user: StoredUser): Promise<void> {
    db.prepare(
      'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(user.id, user.email, user.name, user.passwordHash, user.role, user.createdAt);
  }

  // --- Workspaces ---
  async getWorkspaceBySlug(slug: string): Promise<StoredWorkspace | null> {
    const row = db
      .prepare('SELECT id, name, slug, description, owner_id as ownerId, created_at as createdAt, updated_at as updatedAt FROM workspaces WHERE slug = ?')
      .get(slug) as StoredWorkspace | undefined;
    return row ?? null;
  }

  async getWorkspaceById(id: string): Promise<StoredWorkspace | null> {
    const row = db
      .prepare('SELECT id, name, slug, description, owner_id as ownerId, created_at as createdAt, updated_at as updatedAt FROM workspaces WHERE id = ?')
      .get(id) as StoredWorkspace | undefined;
    return row ?? null;
  }

  async listWorkspacesForUser(
    userId: string
  ): Promise<Array<StoredWorkspace & { role: 'owner' | 'admin' | 'member' }>> {
    return db
      .prepare(
        `SELECT w.id, w.name, w.slug, w.description, w.owner_id as ownerId, wm.role, w.created_at as createdAt, w.updated_at as updatedAt
         FROM workspaces w
         JOIN workspace_members wm ON wm.workspace_id = w.id
         WHERE wm.user_id = ?
         ORDER BY w.created_at ASC`
      )
      .all(userId) as Array<StoredWorkspace & { role: 'owner' | 'admin' | 'member' }>;
  }

  async getWorkspaceMembership(workspaceId: string, userId: string): Promise<StoredMembership | null> {
    const row = db
      .prepare(
        'SELECT workspace_id as workspaceId, user_id as userId, role, created_at as createdAt FROM workspace_members WHERE workspace_id = ? AND user_id = ?'
      )
      .get(workspaceId, userId) as StoredMembership | undefined;
    return row ?? null;
  }

  async createWorkspace(ws: StoredWorkspace, ownerMembership: StoredMembership): Promise<void> {
    const tx = db.transaction(() => {
      db.prepare(
        'INSERT INTO workspaces (id, name, slug, description, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(ws.id, ws.name, ws.slug, ws.description, ws.ownerId, ws.createdAt, ws.updatedAt);

      db.prepare(
        'INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?)'
      ).run(ownerMembership.workspaceId, ownerMembership.userId, ownerMembership.role, ownerMembership.createdAt);
    });
    tx();
  }

  async updateWorkspace(
    workspaceId: string,
    patch: { name: string; description: string; updatedAt: string }
  ): Promise<void> {
    db.prepare('UPDATE workspaces SET name = ?, description = ?, updated_at = ? WHERE id = ?').run(
      patch.name,
      patch.description,
      patch.updatedAt,
      workspaceId
    );
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    db.prepare('DELETE FROM workspaces WHERE id = ?').run(workspaceId);
  }

  // --- API Keys ---
  async listApiKeys(workspaceId: string): Promise<StoredApiKey[]> {
    const rows = db
      .prepare(
        `SELECT id, workspace_id as workspaceId, name, key_prefix as keyPrefix, key_hash as keyHash,
                scoped_page_ids as scopedRaw, last_used_at as lastUsedAt, created_by as createdBy,
                created_at as createdAt, revoked_at as revokedAt
         FROM api_keys WHERE workspace_id = ? ORDER BY created_at DESC`
      )
      .all(workspaceId) as Array<Omit<StoredApiKey, 'scopedPageIds'> & { scopedRaw: string | null }>;

    return rows.map(({ scopedRaw, ...rest }) => ({
      ...rest,
      scopedPageIds: scopedRaw ? (JSON.parse(scopedRaw) as string[]) : null,
    }));
  }

  async getApiKeyByHash(keyHash: string): Promise<StoredApiKey | null> {
    const row = db
      .prepare(
        `SELECT id, workspace_id as workspaceId, name, key_prefix as keyPrefix, key_hash as keyHash,
                scoped_page_ids as scopedRaw, last_used_at as lastUsedAt, created_by as createdBy,
                created_at as createdAt, revoked_at as revokedAt
         FROM api_keys WHERE key_hash = ? LIMIT 1`
      )
      .get(keyHash) as (Omit<StoredApiKey, 'scopedPageIds'> & { scopedRaw: string | null }) | undefined;
    if (!row) return null;
    const { scopedRaw, ...rest } = row;
    return {
      ...rest,
      scopedPageIds: scopedRaw ? (JSON.parse(scopedRaw) as string[]) : null,
    };
  }

  async createApiKey(apiKey: StoredApiKey): Promise<void> {
    db.prepare(
      `INSERT INTO api_keys (id, workspace_id, name, key_prefix, key_hash, scoped_page_ids, last_used_at, created_by, created_at, revoked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      apiKey.id,
      apiKey.workspaceId,
      apiKey.name,
      apiKey.keyPrefix,
      apiKey.keyHash,
      apiKey.scopedPageIds ? JSON.stringify(apiKey.scopedPageIds) : null,
      apiKey.lastUsedAt,
      apiKey.createdBy,
      apiKey.createdAt,
      apiKey.revokedAt
    );
  }

  async touchApiKey(keyId: string, lastUsedAt: string): Promise<void> {
    db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(lastUsedAt, keyId);
  }

  async revokeApiKey(workspaceId: string, keyId: string, revokedAt: string): Promise<boolean> {
    const res = db
      .prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL')
      .run(revokedAt, keyId, workspaceId);
    return res.changes > 0;
  }

  // --- Pages ---
  async listWorkspacePages(workspaceId: string): Promise<StoredPage[]> {
    const rows = db
      .prepare('SELECT * FROM pages WHERE workspace_id = ? ORDER BY sort_order ASC, created_at ASC')
      .all(workspaceId) as PageRow[];
    return rows.map(mapPageRow);
  }

  async getPageById(workspaceId: string, pageId: string): Promise<StoredPage | null> {
    const row = db
      .prepare('SELECT * FROM pages WHERE workspace_id = ? AND id = ? LIMIT 1')
      .get(workspaceId, pageId) as PageRow | undefined;
    return row ? mapPageRow(row) : null;
  }

  async getPageByIdOrSlug(workspaceId: string, idOrSlug: string): Promise<StoredPage | null> {
    const row = db
      .prepare('SELECT * FROM pages WHERE workspace_id = ? AND (id = ? OR slug = ?) LIMIT 1')
      .get(workspaceId, idOrSlug, idOrSlug) as PageRow | undefined;
    return row ? mapPageRow(row) : null;
  }

  async pageSlugExists(workspaceId: string, slug: string, excludePageId?: string): Promise<boolean> {
    const row = excludePageId
      ? db
          .prepare('SELECT id FROM pages WHERE workspace_id = ? AND slug = ? AND id != ? LIMIT 1')
          .get(workspaceId, slug, excludePageId)
      : db
          .prepare('SELECT id FROM pages WHERE workspace_id = ? AND slug = ? LIMIT 1')
          .get(workspaceId, slug);
    return Boolean(row);
  }

  async createPage(page: StoredPage): Promise<void> {
    db.prepare(
      `INSERT INTO pages (id, workspace_id, parent_id, slug, type, title, icon, sort_order, content_markdown, board_config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      page.id,
      page.workspaceId,
      page.parentId,
      page.slug,
      page.type,
      page.title,
      page.icon,
      page.sortOrder,
      page.contentMarkdown,
      page.boardConfig ? JSON.stringify(page.boardConfig) : null,
      page.createdAt,
      page.updatedAt
    );
  }

  async updatePage(page: StoredPage): Promise<void> {
    db.prepare(
      `UPDATE pages
       SET title = ?, slug = ?, parent_id = ?, icon = ?, sort_order = ?, content_markdown = ?, board_config = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      page.title,
      page.slug,
      page.parentId,
      page.icon,
      page.sortOrder,
      page.contentMarkdown,
      page.boardConfig ? JSON.stringify(page.boardConfig) : null,
      page.updatedAt,
      page.id,
      page.workspaceId
    );
  }

  async deletePagesByIds(workspaceId: string, pageIds: string[]): Promise<void> {
    const tx = db.transaction(() => {
      for (const pid of pageIds) {
        db.prepare('DELETE FROM pages WHERE id = ? AND workspace_id = ?').run(pid, workspaceId);
      }
    });
    tx();
  }

  async reorderPages(
    workspaceId: string,
    orderedIds: string[],
    parentId: string | null
  ): Promise<void> {
    const tx = db.transaction(() => {
      orderedIds.forEach((id, idx) => {
        db.prepare('UPDATE pages SET sort_order = ?, parent_id = ? WHERE id = ? AND workspace_id = ?').run(
          idx,
          parentId,
          id,
          workspaceId
        );
      });
    });
    tx();
  }

  // --- Sessions ---
  async listBoardSessions(workspaceId: string, boardId: string): Promise<StoredSession[]> {
    const rows = db
      .prepare(
        'SELECT * FROM board_sessions WHERE workspace_id = ? AND board_id = ? ORDER BY date DESC, sequence_num DESC, created_at DESC'
      )
      .all(workspaceId, boardId) as SessionRow[];
    return rows.map(mapSessionRow);
  }

  async getSessionById(
    workspaceId: string,
    boardId: string,
    sessionId: string
  ): Promise<StoredSession | null> {
    const row = db
      .prepare('SELECT * FROM board_sessions WHERE id = ? AND workspace_id = ? AND board_id = ? LIMIT 1')
      .get(sessionId, workspaceId, boardId) as SessionRow | undefined;
    return row ? mapSessionRow(row) : null;
  }

  async createBoardSession(session: StoredSession): Promise<void> {
    db.prepare(
      `INSERT INTO board_sessions (id, workspace_id, board_id, title, date, area, external_run_id, notes, sequence_num, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      session.id,
      session.workspaceId,
      session.boardId,
      session.title,
      session.date,
      session.area,
      session.externalRunId,
      session.notes,
      session.sequenceNum,
      session.createdAt,
      session.updatedAt
    );
  }

  async deleteBoardSession(workspaceId: string, boardId: string, sessionId: string): Promise<boolean> {
    const res = db
      .prepare('DELETE FROM board_sessions WHERE id = ? AND workspace_id = ? AND board_id = ?')
      .run(sessionId, workspaceId, boardId);
    return res.changes > 0;
  }

  // --- Items ---
  async listWorkspaceItems(workspaceId: string): Promise<StoredItem[]> {
    const rows = db
      .prepare('SELECT * FROM board_items WHERE workspace_id = ?')
      .all(workspaceId) as ItemRow[];
    return rows.map(mapItemRow);
  }

  async listBoardItems(workspaceId: string, boardId: string): Promise<StoredItem[]> {
    const rows = db
      .prepare(
        'SELECT * FROM board_items WHERE workspace_id = ? AND board_id = ? ORDER BY created_at DESC, sort_order ASC'
      )
      .all(workspaceId, boardId) as ItemRow[];
    return rows.map(mapItemRow);
  }

  async getItemById(workspaceId: string, itemId: string): Promise<StoredItem | null> {
    const row = db
      .prepare('SELECT * FROM board_items WHERE workspace_id = ? AND id = ? LIMIT 1')
      .get(workspaceId, itemId) as ItemRow | undefined;
    return row ? mapItemRow(row) : null;
  }

  async createBoardItem(item: StoredItem): Promise<void> {
    db.prepare(
      `INSERT INTO board_items (id, workspace_id, board_id, session_id, title, normalized_title, status_id, fields_json, body_markdown, rejection_reason, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      item.id,
      item.workspaceId,
      item.boardId,
      item.sessionId,
      item.title,
      item.normalizedTitle,
      item.statusId,
      JSON.stringify(item.fields),
      item.bodyMarkdown,
      item.rejectionReason,
      item.sortOrder,
      item.createdAt,
      item.updatedAt
    );
  }

  async createBoardItemsBatch(items: StoredItem[]): Promise<void> {
    const stmt = db.prepare(
      `INSERT INTO board_items (id, workspace_id, board_id, session_id, title, normalized_title, status_id, fields_json, body_markdown, rejection_reason, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const tx = db.transaction(() => {
      for (const item of items) {
        stmt.run(
          item.id,
          item.workspaceId,
          item.boardId,
          item.sessionId,
          item.title,
          item.normalizedTitle,
          item.statusId,
          JSON.stringify(item.fields),
          item.bodyMarkdown,
          item.rejectionReason,
          item.sortOrder,
          item.createdAt,
          item.updatedAt
        );
      }
    });
    tx();
  }

  async updateBoardItem(item: StoredItem): Promise<void> {
    db.prepare(
      `UPDATE board_items
       SET title = ?, normalized_title = ?, status_id = ?, session_id = ?, fields_json = ?, body_markdown = ?, rejection_reason = ?, sort_order = ?, updated_at = ?
       WHERE id = ? AND workspace_id = ?`
    ).run(
      item.title,
      item.normalizedTitle,
      item.statusId,
      item.sessionId,
      JSON.stringify(item.fields),
      item.bodyMarkdown,
      item.rejectionReason,
      item.sortOrder,
      item.updatedAt,
      item.id,
      item.workspaceId
    );
  }

  async deleteBoardItem(workspaceId: string, itemId: string): Promise<boolean> {
    const res = db
      .prepare('DELETE FROM board_items WHERE id = ? AND workspace_id = ?')
      .run(itemId, workspaceId);
    return res.changes > 0;
  }
}
