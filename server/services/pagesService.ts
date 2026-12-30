import crypto from 'node:crypto';
import { getStore } from '../store/index.js';
import type { StoredItem, StoredPage, StoredSession } from '../store/types.js';
import { slugify } from '../utils/slug.js';
import { evaluateDuplicate, normalizeText, type HistoricalItemRef } from '../utils/similarity.js';
import { cloneTemplateConfig } from '../../shared/templates.js';
import type {
  BoardConfig,
  BoardItemDTO,
  BoardMetricsDTO,
  BoardSessionDTO,
  BoardTemplateId,
  DuplicateCheckResult,
  PageDTO,
  PageTreeNode,
  PageType,
  StatusCategory,
  StatusDef,
} from '../../shared/types.js';

export async function ensureUniquePageSlug(
  workspaceId: string,
  desired: string,
  excludePageId?: string
): Promise<string> {
  const store = getStore();
  const base = slugify(desired);
  let candidate = base;
  let counter = 2;
  while (await store.pageSlugExists(workspaceId, candidate, excludePageId)) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
}

export async function getPageByIdOrSlug(
  workspaceId: string,
  idOrSlug: string
): Promise<PageDTO | null> {
  return getStore().getPageByIdOrSlug(workspaceId, idOrSlug);
}

export async function getWorkspacePages(workspaceId: string): Promise<PageDTO[]> {
  return getStore().listWorkspacePages(workspaceId);
}

export async function getDescendantPageIds(
  workspaceId: string,
  rootIds: string[]
): Promise<Set<string>> {
  const allPages = await getStore().listWorkspacePages(workspaceId);
  const childrenMap = new Map<string, string[]>();
  for (const p of allPages) {
    if (p.parentId) {
      const list = childrenMap.get(p.parentId) ?? [];
      list.push(p.id);
      childrenMap.set(p.parentId, list);
    }
  }
  const allowed = new Set<string>();
  const queue = [...rootIds];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (allowed.has(curr)) continue;
    allowed.add(curr);
    const kids = childrenMap.get(curr) ?? [];
    for (const k of kids) queue.push(k);
  }
  return allowed;
}

function emptyCategoryCounts(): Record<StatusCategory, number> {
  return {
    inbox: 0,
    review: 0,
    approved: 0,
    in_progress: 0,
    done: 0,
    rejected: 0,
  };
}

export async function getBoardStatsMap(
  workspaceId: string,
  pages: PageDTO[]
): Promise<
  Map<
    string,
    { totalItems: number; byStatus: Record<string, number>; byCategory: Record<StatusCategory, number> }
  >
> {
  const result = new Map<
    string,
    { totalItems: number; byStatus: Record<string, number>; byCategory: Record<StatusCategory, number> }
  >();
  const boardMap = new Map<string, BoardConfig>();
  for (const p of pages) {
    if (p.type === 'board' && p.boardConfig) {
      boardMap.set(p.id, p.boardConfig);
      const byStatus: Record<string, number> = {};
      for (const st of p.boardConfig.statuses) {
        byStatus[st.id] = 0;
      }
      result.set(p.id, {
        totalItems: 0,
        byStatus,
        byCategory: emptyCategoryCounts(),
      });
    }
  }

  if (boardMap.size === 0) return result;

  const allItems = await getStore().listWorkspaceItems(workspaceId);
  for (const item of allItems) {
    const entry = result.get(item.boardId);
    const cfg = boardMap.get(item.boardId);
    if (!entry || !cfg) continue;
    entry.totalItems += 1;
    entry.byStatus[item.statusId] = (entry.byStatus[item.statusId] ?? 0) + 1;
    const st = cfg.statuses.find((s) => s.id === item.statusId);
    if (st) {
      entry.byCategory[st.category] = (entry.byCategory[st.category] ?? 0) + 1;
    }
  }
  return result;
}

export async function buildPageTree(
  workspaceId: string,
  allowedIds?: Set<string> | null
): Promise<PageTreeNode[]> {
  const allPages = await getWorkspacePages(workspaceId);
  const pages = allowedIds ? allPages.filter((p) => allowedIds.has(p.id)) : allPages;
  const statsMap = await getBoardStatsMap(workspaceId, pages);

  const nodeMap = new Map<string, PageTreeNode>();
  for (const p of pages) {
    nodeMap.set(p.id, {
      id: p.id,
      slug: p.slug,
      parentId: p.parentId,
      type: p.type,
      title: p.title,
      icon: p.icon,
      sortOrder: p.sortOrder,
      boardConfig: p.type === 'board' ? p.boardConfig : undefined,
      stats: p.type === 'board' ? statsMap.get(p.id) : undefined,
      children: [],
    });
  }

  const roots: PageTreeNode[] = [];
  for (const p of pages) {
    const node = nodeMap.get(p.id)!;
    if (p.parentId && nodeMap.has(p.parentId)) {
      nodeMap.get(p.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortNodes = (nodes: PageTreeNode[]) => {
    nodes.sort((a, b) => a.sortOrder - b.sortOrder);
    for (const n of nodes) sortNodes(n.children);
  };
  sortNodes(roots);

  return roots;
}

export async function createPage(
  workspaceId: string,
  input: {
    title: string;
    type: PageType;
    parentId?: string | null;
    slug?: string;
    icon?: string;
    contentMarkdown?: string;
    template?: BoardTemplateId;
    boardConfig?: BoardConfig;
  }
): Promise<PageDTO> {
  const store = getStore();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const parentId = input.parentId || null;

  if (parentId) {
    const parentExists = await store.getPageById(workspaceId, parentId);
    if (!parentExists) {
      throw new Error('Parent page not found in this workspace');
    }
  }

  const allPages = await store.listWorkspacePages(workspaceId);
  const siblings = allPages.filter((p) => p.parentId === parentId);
  const maxSort = siblings.reduce((m, s) => Math.max(m, s.sortOrder), -1);

  const slug = await ensureUniquePageSlug(workspaceId, input.slug || input.title);
  let boardConfig: BoardConfig | null = null;
  if (input.type === 'board') {
    boardConfig = input.boardConfig ?? cloneTemplateConfig(input.template ?? 'blank');
  }

  const defaultIcon =
    input.icon ||
    (input.type === 'hub' ? 'folder' : input.type === 'doc' ? 'file-text' : 'kanban');

  const page: StoredPage = {
    id,
    workspaceId,
    parentId,
    slug,
    type: input.type,
    title: input.title.trim(),
    icon: defaultIcon,
    sortOrder: maxSort + 1,
    contentMarkdown: input.contentMarkdown ?? '',
    boardConfig,
    createdAt: now,
    updatedAt: now,
  };

  await store.createPage(page);
  return page;
}

export async function updatePage(
  workspaceId: string,
  idOrSlug: string,
  patch: {
    title?: string;
    slug?: string;
    parentId?: string | null;
    icon?: string;
    sortOrder?: number;
    contentMarkdown?: string;
    boardConfig?: BoardConfig;
  }
): Promise<PageDTO | null> {
  const store = getStore();
  const existing = await store.getPageByIdOrSlug(workspaceId, idOrSlug);
  if (!existing) return null;

  let nextParentId = existing.parentId;
  if (patch.parentId !== undefined) {
    if (patch.parentId === existing.id) {
      throw new Error('A page cannot be its own parent');
    }
    if (patch.parentId) {
      const descendants = await getDescendantPageIds(workspaceId, [existing.id]);
      if (descendants.has(patch.parentId)) {
        throw new Error('Cannot move a page into one of its descendants');
      }
      const parentExists = await store.getPageById(workspaceId, patch.parentId);
      if (!parentExists) {
        throw new Error('Target parent page not found');
      }
    }
    nextParentId = patch.parentId;
  }

  const updated: StoredPage = {
    ...existing,
    title: patch.title !== undefined ? patch.title.trim() : existing.title,
    slug:
      patch.slug !== undefined
        ? await ensureUniquePageSlug(workspaceId, patch.slug, existing.id)
        : existing.slug,
    parentId: nextParentId,
    icon: patch.icon !== undefined ? patch.icon : existing.icon,
    sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : existing.sortOrder,
    contentMarkdown:
      patch.contentMarkdown !== undefined ? patch.contentMarkdown : existing.contentMarkdown,
    boardConfig:
      patch.boardConfig !== undefined && existing.type === 'board'
        ? patch.boardConfig
        : existing.boardConfig,
    updatedAt: new Date().toISOString(),
  };

  await store.updatePage(updated);
  return updated;
}

export async function deletePage(workspaceId: string, idOrSlug: string): Promise<boolean> {
  const store = getStore();
  const existing = await store.getPageByIdOrSlug(workspaceId, idOrSlug);
  if (!existing) return false;
  const toDelete = Array.from(await getDescendantPageIds(workspaceId, [existing.id]));
  await store.deletePagesByIds(workspaceId, toDelete);
  return true;
}

export async function listBoardSessions(
  workspaceId: string,
  board: PageDTO
): Promise<BoardSessionDTO[]> {
  const store = getStore();
  const [sessions, items] = await Promise.all([
    store.listBoardSessions(workspaceId, board.id),
    store.listBoardItems(workspaceId, board.id),
  ]);

  const statusCategoryMap = new Map<string, StatusCategory>();
  for (const s of board.boardConfig?.statuses ?? []) {
    statusCategoryMap.set(s.id, s.category);
  }

  const countsMap = new Map<string, NonNullable<BoardSessionDTO['counts']>>();
  for (const item of items) {
    if (!item.sessionId) continue;
    const curr = countsMap.get(item.sessionId) ?? {
      total: 0,
      inbox: 0,
      review: 0,
      approved: 0,
      in_progress: 0,
      done: 0,
      rejected: 0,
    };
    curr.total += 1;
    const cat = statusCategoryMap.get(item.statusId);
    if (cat) curr[cat] += 1;
    countsMap.set(item.sessionId, curr);
  }

  return sessions.map((r) => ({
    ...r,
    counts: countsMap.get(r.id) ?? {
      total: 0,
      inbox: 0,
      review: 0,
      approved: 0,
      in_progress: 0,
      done: 0,
      rejected: 0,
    },
  }));
}

export async function createBoardSession(
  workspaceId: string,
  board: PageDTO,
  input: {
    title?: string;
    date?: string;
    area?: string;
    externalRunId?: string | null;
    notes?: string;
  }
): Promise<BoardSessionDTO> {
  const store = getStore();
  const now = new Date().toISOString();
  const date = input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : now.slice(0, 10);
  const area = (input.area ?? '').trim();

  const existing = await store.listBoardSessions(workspaceId, board.id);
  const maxSeq = existing
    .filter((s) => s.date === date)
    .reduce((m, s) => Math.max(m, s.sequenceNum), 0);
  const sequenceNum = maxSeq + 1;

  const defaultTitle = area
    ? `${date} · Lluvia #${sequenceNum} · ${area}`
    : `${date} · Lluvia #${sequenceNum}`;
  const title = input.title?.trim() || defaultTitle;
  const id = crypto.randomUUID();

  const session: StoredSession = {
    id,
    workspaceId,
    boardId: board.id,
    title,
    date,
    area,
    externalRunId: input.externalRunId?.trim() || null,
    notes: input.notes ?? '',
    sequenceNum,
    createdAt: now,
    updatedAt: now,
  };

  await store.createBoardSession(session);

  return {
    ...session,
    counts: {
      total: 0,
      inbox: 0,
      review: 0,
      approved: 0,
      in_progress: 0,
      done: 0,
      rejected: 0,
    },
  };
}

export async function deleteBoardSession(
  workspaceId: string,
  boardId: string,
  sessionId: string
): Promise<boolean> {
  return getStore().deleteBoardSession(workspaceId, boardId, sessionId);
}

function resolveStatusDef(board: PageDTO, statusInput?: string): StatusDef {
  const statuses = board.boardConfig?.statuses ?? [];
  if (statuses.length === 0) {
    return {
      id: statusInput || 'inbox',
      label: statusInput || 'Inbox',
      color: '#5865f2',
      order: 0,
      category: 'inbox',
    };
  }
  if (statusInput) {
    const byId = statuses.find((s) => s.id === statusInput);
    if (byId) return byId;
    const lower = statusInput.toLowerCase();
    const byLabel = statuses.find((s) => s.label.toLowerCase() === lower);
    if (byLabel) return byLabel;
  }
  const inbox = statuses.find((s) => s.category === 'inbox');
  return inbox ?? statuses[0];
}

function mapStoredItem(
  row: StoredItem,
  board: PageDTO,
  sessionTitleMap: Map<string, string>,
  includeBody: boolean
): BoardItemDTO {
  const statusDef = (board.boardConfig?.statuses ?? []).find((s) => s.id === row.statusId);
  const dto: BoardItemDTO = {
    id: row.id,
    workspaceId: row.workspaceId,
    boardId: row.boardId,
    sessionId: row.sessionId,
    sessionTitle: row.sessionId ? (sessionTitleMap.get(row.sessionId) ?? null) : null,
    title: row.title,
    statusId: row.statusId,
    statusLabel: statusDef?.label ?? row.statusId,
    statusCategory: statusDef?.category ?? 'inbox',
    fields: row.fields ?? {},
    rejectionReason: row.rejectionReason,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
  if (includeBody) {
    dto.bodyMarkdown = row.bodyMarkdown;
  }
  return dto;
}

export function extractFieldFilters(query: Record<string, unknown>): Record<string, string> {
  const filters: Record<string, string> = {};
  for (const [key, val] of Object.entries(query)) {
    if (key.startsWith('field.') && typeof val === 'string' && val.trim() !== '') {
      filters[key.slice(6)] = val.trim();
    }
  }
  return filters;
}

function matchesFieldFilters(
  fields: Record<string, unknown>,
  fieldFilters: Record<string, string>
): boolean {
  for (const [key, expected] of Object.entries(fieldFilters)) {
    const actual = fields[key];
    if (actual === undefined || actual === null) return false;
    const expNorm = normalizeText(expected);
    if (Array.isArray(actual)) {
      const ok = actual.some((v) => normalizeText(String(v)) === expNorm);
      if (!ok) return false;
    } else if (typeof actual === 'boolean') {
      if (String(actual) !== expected.toLowerCase()) return false;
    } else {
      if (normalizeText(String(actual)) !== expNorm) return false;
    }
  }
  return true;
}

export async function listBoardItems(
  workspaceId: string,
  board: PageDTO,
  opts: {
    status?: string;
    category?: string;
    sessionId?: string;
    q?: string;
    fieldFilters?: Record<string, string>;
    includeBody?: boolean;
    limit?: number;
    offset?: number;
  } = {}
): Promise<{ items: BoardItemDTO[]; total: number }> {
  const store = getStore();
  const [rows, sessions] = await Promise.all([
    store.listBoardItems(workspaceId, board.id),
    store.listBoardSessions(workspaceId, board.id),
  ]);

  const sessionTitleMap = new Map<string, string>(sessions.map((s) => [s.id, s.title]));
  const statusMap = new Map<string, StatusDef>(
    (board.boardConfig?.statuses ?? []).map((s) => [s.id, s])
  );

  const qNorm = opts.q ? normalizeText(opts.q) : '';
  const statusFilter = opts.status?.trim();
  const categoryFilter = opts.category?.trim();
  const sessionFilter = opts.sessionId?.trim();
  const fieldFilters = opts.fieldFilters ?? {};

  const filtered: BoardItemDTO[] = [];
  for (const row of rows) {
    if (statusFilter) {
      const st = statusMap.get(row.statusId);
      if (row.statusId !== statusFilter && st?.label.toLowerCase() !== statusFilter.toLowerCase()) {
        continue;
      }
    }
    if (categoryFilter) {
      const st = statusMap.get(row.statusId);
      if (!st || st.category !== categoryFilter) continue;
    }
    if (sessionFilter) {
      if (sessionFilter === 'none') {
        if (row.sessionId !== null) continue;
      } else if (row.sessionId !== sessionFilter) {
        continue;
      }
    }

    const dto = mapStoredItem(row, board, sessionTitleMap, opts.includeBody ?? true);
    if (Object.keys(fieldFilters).length > 0 && !matchesFieldFilters(dto.fields, fieldFilters)) {
      continue;
    }
    if (qNorm) {
      const haystack = normalizeText(
        `${dto.title} ${Object.values(dto.fields).join(' ')} ${row.bodyMarkdown || ''} ${dto.rejectionReason || ''}`
      );
      if (!haystack.includes(qNorm)) continue;
    }
    filtered.push(dto);
  }

  const total = filtered.length;
  const offset = Math.max(0, opts.offset ?? 0);
  const limit = opts.limit !== undefined ? Math.min(Math.max(1, opts.limit), 1000) : total;
  const sliced = filtered.slice(offset, offset + limit);

  return { items: sliced, total };
}

export async function getHistoricalRefs(
  workspaceId: string,
  board: PageDTO,
  fieldFilter?: Record<string, string>
): Promise<HistoricalItemRef[]> {
  const rows = await getStore().listBoardItems(workspaceId, board.id);
  const statusMap = new Map<string, StatusDef>(
    (board.boardConfig?.statuses ?? []).map((s) => [s.id, s])
  );

  const refs: HistoricalItemRef[] = [];
  for (const row of rows) {
    const fields = row.fields ?? {};
    if (fieldFilter && Object.keys(fieldFilter).length > 0 && !matchesFieldFilters(fields, fieldFilter)) {
      continue;
    }
    const st = statusMap.get(row.statusId);
    refs.push({
      id: row.id,
      title: row.title,
      normalizedTitle: row.normalizedTitle,
      statusId: row.statusId,
      statusLabel: st?.label ?? row.statusId,
      statusCategory: st?.category ?? 'inbox',
      rejectionReason: row.rejectionReason,
      sessionId: row.sessionId,
      fields,
    });
  }
  return refs;
}

export async function checkBoardDuplicates(
  workspaceId: string,
  board: PageDTO,
  candidates: string[],
  fieldFilter?: Record<string, string>
): Promise<DuplicateCheckResult[]> {
  const historical = await getHistoricalRefs(workspaceId, board, fieldFilter);
  return candidates.map((c) => evaluateDuplicate(c, historical));
}

export async function createBoardItem(
  workspaceId: string,
  board: PageDTO,
  input: {
    title: string;
    status?: string;
    sessionId?: string | null;
    fields?: Record<string, unknown>;
    bodyMarkdown?: string;
    rejectionReason?: string | null;
    skipIfDuplicate?: boolean;
  }
): Promise<{ item: BoardItemDTO | null; skippedDuplicate: DuplicateCheckResult | null }> {
  const store = getStore();
  const title = input.title.trim();
  if (!title) {
    throw new Error('Item title is required');
  }

  if (input.skipIfDuplicate) {
    const historical = await getHistoricalRefs(workspaceId, board);
    const check = evaluateDuplicate(title, historical);
    if (check.isDuplicate) {
      return { item: null, skippedDuplicate: check };
    }
  }

  const statusDef = resolveStatusDef(board, input.status);
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const fields = input.fields ?? {};
  const rejectionReason =
    input.rejectionReason ??
    (typeof fields.motivo_descarte === 'string' && fields.motivo_descarte.trim()
      ? fields.motivo_descarte.trim()
      : null);

  let sessionTitle: string | null = null;
  if (input.sessionId) {
    const sess = await store.getSessionById(workspaceId, board.id, input.sessionId);
    if (!sess) {
      throw new Error('Session not found in this board');
    }
    sessionTitle = sess.title;
  }

  const stored: StoredItem = {
    id,
    workspaceId,
    boardId: board.id,
    sessionId: input.sessionId ?? null,
    title,
    normalizedTitle: normalizeText(title),
    statusId: statusDef.id,
    fields,
    bodyMarkdown: input.bodyMarkdown ?? '',
    rejectionReason,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
  };

  await store.createBoardItem(stored);

  return {
    item: {
      id,
      workspaceId,
      boardId: board.id,
      sessionId: stored.sessionId,
      sessionTitle,
      title,
      statusId: statusDef.id,
      statusLabel: statusDef.label,
      statusCategory: statusDef.category,
      fields,
      bodyMarkdown: stored.bodyMarkdown,
      rejectionReason,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    skippedDuplicate: null,
  };
}

export async function batchCreateBoardItems(
  workspaceId: string,
  board: PageDTO,
  input: {
    sessionId?: string | null;
    sessionTitle?: string;
    sessionDate?: string;
    sessionArea?: string;
    externalRunId?: string;
    sessionNotes?: string;
    autoCreateSession?: boolean;
    dedupe?: boolean;
    items: Array<{
      title: string;
      status?: string;
      fields?: Record<string, unknown>;
      bodyMarkdown?: string;
      rejectionReason?: string | null;
    }>;
  }
): Promise<{
  session: BoardSessionDTO | null;
  created: BoardItemDTO[];
  skippedDuplicates: DuplicateCheckResult[];
}> {
  const store = getStore();
  let session: BoardSessionDTO | null = null;
  let targetSessionId: string | null = input.sessionId ?? null;

  if (!targetSessionId && (input.sessionTitle || input.autoCreateSession)) {
    session = await createBoardSession(workspaceId, board, {
      title: input.sessionTitle,
      date: input.sessionDate,
      area: input.sessionArea,
      externalRunId: input.externalRunId,
      notes: input.sessionNotes,
    });
    targetSessionId = session.id;
  } else if (targetSessionId) {
    const existingSessions = await listBoardSessions(workspaceId, board);
    session = existingSessions.find((s) => s.id === targetSessionId) ?? null;
    if (!session) {
      throw new Error('Specified sessionId not found in this board');
    }
  }

  const dedupe = input.dedupe ?? false;
  const historical = dedupe ? await getHistoricalRefs(workspaceId, board) : [];
  const created: BoardItemDTO[] = [];
  const toInsert: StoredItem[] = [];
  const skippedDuplicates: DuplicateCheckResult[] = [];

  for (const rawItem of input.items) {
    const title = (rawItem.title ?? '').trim();
    if (!title) continue;

    if (dedupe) {
      const check = evaluateDuplicate(title, historical);
      if (check.isDuplicate) {
        skippedDuplicates.push(check);
        continue;
      }
    }

    const statusDef = resolveStatusDef(board, rawItem.status);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const fields = rawItem.fields ?? {};
    const rejectionReason =
      rawItem.rejectionReason ??
      (typeof fields.motivo_descarte === 'string' && fields.motivo_descarte.trim()
        ? fields.motivo_descarte.trim()
        : null);
    const normTitle = normalizeText(title);

    toInsert.push({
      id,
      workspaceId,
      boardId: board.id,
      sessionId: targetSessionId,
      title,
      normalizedTitle: normTitle,
      statusId: statusDef.id,
      fields,
      bodyMarkdown: rawItem.bodyMarkdown ?? '',
      rejectionReason,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    });

    created.push({
      id,
      workspaceId,
      boardId: board.id,
      sessionId: targetSessionId,
      sessionTitle: session?.title ?? null,
      title,
      statusId: statusDef.id,
      statusLabel: statusDef.label,
      statusCategory: statusDef.category,
      fields,
      bodyMarkdown: rawItem.bodyMarkdown ?? '',
      rejectionReason,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (dedupe) {
      historical.push({
        id,
        title,
        normalizedTitle: normTitle,
        statusId: statusDef.id,
        statusLabel: statusDef.label,
        statusCategory: statusDef.category,
        rejectionReason,
        sessionId: targetSessionId,
        fields,
      });
    }
  }

  if (toInsert.length > 0) {
    await store.createBoardItemsBatch(toInsert);
  }

  if (session) {
    const refreshed = (await listBoardSessions(workspaceId, board)).find(
      (s) => s.id === session!.id
    );
    if (refreshed) session = refreshed;
  }

  return { session, created, skippedDuplicates };
}

export async function getItemById(
  workspaceId: string,
  itemId: string
): Promise<BoardItemDTO | null> {
  const store = getStore();
  const row = await store.getItemById(workspaceId, itemId);
  if (!row) return null;
  const board = await store.getPageById(workspaceId, row.boardId);
  if (!board) return null;
  const sessionTitleMap = new Map<string, string>();
  if (row.sessionId) {
    const sess = await store.getSessionById(workspaceId, board.id, row.sessionId);
    if (sess) sessionTitleMap.set(sess.id, sess.title);
  }
  return mapStoredItem(row, board, sessionTitleMap, true);
}

export async function updateBoardItem(
  workspaceId: string,
  itemId: string,
  patch: {
    title?: string;
    status?: string;
    statusId?: string;
    sessionId?: string | null;
    fields?: Record<string, unknown>;
    bodyMarkdown?: string;
    rejectionReason?: string | null;
    sortOrder?: number;
  }
): Promise<BoardItemDTO | null> {
  const store = getStore();
  const row = await store.getItemById(workspaceId, itemId);
  if (!row) return null;

  const board = await store.getPageById(workspaceId, row.boardId);
  if (!board) return null;

  const nextTitle = patch.title !== undefined ? patch.title.trim() : row.title;
  const nextStatusInput = patch.status ?? patch.statusId;
  const nextStatusId = nextStatusInput
    ? resolveStatusDef(board, nextStatusInput).id
    : row.statusId;

  const nextSessionId = patch.sessionId !== undefined ? patch.sessionId : row.sessionId;
  if (nextSessionId) {
    const sess = await store.getSessionById(workspaceId, board.id, nextSessionId);
    if (!sess) throw new Error('Session not found in this board');
  }

  const nextFields =
    patch.fields !== undefined ? { ...(row.fields ?? {}), ...patch.fields } : { ...(row.fields ?? {}) };

  let nextRejectionReason =
    patch.rejectionReason !== undefined ? patch.rejectionReason : row.rejectionReason;

  const hasMotivoField = (board.boardConfig?.fields ?? []).some((f) => f.id === 'motivo_descarte');
  if (patch.rejectionReason !== undefined && hasMotivoField) {
    nextFields.motivo_descarte = patch.rejectionReason ?? '';
  } else if (
    patch.fields &&
    typeof patch.fields.motivo_descarte === 'string' &&
    patch.rejectionReason === undefined
  ) {
    nextRejectionReason = patch.fields.motivo_descarte.trim() || null;
  }

  const updated: StoredItem = {
    ...row,
    title: nextTitle,
    normalizedTitle: normalizeText(nextTitle),
    statusId: nextStatusId,
    sessionId: nextSessionId,
    fields: nextFields,
    bodyMarkdown: patch.bodyMarkdown !== undefined ? patch.bodyMarkdown : row.bodyMarkdown,
    rejectionReason: nextRejectionReason,
    sortOrder: patch.sortOrder !== undefined ? patch.sortOrder : row.sortOrder,
    updatedAt: new Date().toISOString(),
  };

  await store.updateBoardItem(updated);
  return getItemById(workspaceId, itemId);
}

export async function deleteBoardItem(workspaceId: string, itemId: string): Promise<boolean> {
  return getStore().deleteBoardItem(workspaceId, itemId);
}

export async function getBoardSummary(
  workspaceId: string,
  board: PageDTO,
  opts: {
    status?: string;
    category?: string;
    sessionId?: string;
    q?: string;
    fieldFilters?: Record<string, string>;
    limit?: number;
  } = {}
) {
  const { items, total } = await listBoardItems(workspaceId, board, {
    ...opts,
    includeBody: false,
    limit: opts.limit ?? 500,
    offset: 0,
  });

  const compact = items.map((item) => {
    const keyFields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item.fields)) {
      if (v !== '' && v !== null && v !== undefined && !(Array.isArray(v) && v.length === 0)) {
        keyFields[k] = v;
      }
    }
    return {
      id: item.id,
      title: item.title,
      status: item.statusId,
      statusLabel: item.statusLabel,
      statusCategory: item.statusCategory,
      sessionLabel: item.sessionTitle ?? null,
      keyFields,
      rejectionReason: item.rejectionReason,
    };
  });

  return {
    boardId: board.id,
    boardSlug: board.slug,
    boardTitle: board.title,
    total,
    returned: compact.length,
    items: compact,
  };
}

export async function getBoardMetrics(
  workspaceId: string,
  board: PageDTO,
  fieldFilters?: Record<string, string>
): Promise<BoardMetricsDTO> {
  const [{ items }, sessions] = await Promise.all([
    listBoardItems(workspaceId, board, {
      fieldFilters,
      includeBody: false,
      limit: 100000,
    }),
    getStore().listBoardSessions(workspaceId, board.id),
  ]);

  const byStatus: Record<string, number> = {};
  for (const st of board.boardConfig?.statuses ?? []) {
    byStatus[st.id] = 0;
  }
  const byCategory = emptyCategoryCounts();

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let last7DaysCreated = 0;

  for (const item of items) {
    byStatus[item.statusId] = (byStatus[item.statusId] ?? 0) + 1;
    const cat = item.statusCategory ?? 'inbox';
    byCategory[cat] = (byCategory[cat] ?? 0) + 1;
    if (Date.parse(item.createdAt) >= sevenDaysAgo) {
      last7DaysCreated++;
    }
  }

  const total = items.length;
  const approvedAndForward = byCategory.approved + byCategory.in_progress + byCategory.done;
  const approvedPct = total > 0 ? Number(((approvedAndForward / total) * 100).toFixed(1)) : 0;
  const donePct = total > 0 ? Number(((byCategory.done / total) * 100).toFixed(1)) : 0;

  return {
    boardId: board.id,
    boardSlug: board.slug,
    boardTitle: board.title,
    total,
    byStatus,
    byCategory,
    approvedPct,
    donePct,
    last7DaysCreated,
    sessionsCount: sessions.length,
  };
}
