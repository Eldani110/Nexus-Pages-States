import crypto from 'node:crypto';
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { hashApiKey, requireUser, requireWorkspaceMember } from '../middleware/auth.js';
import { createWorkspaceForUser } from './auth.js';
import {
  buildPageTree,
  createBoardItem,
  createBoardSession,
  createPage,
  deleteBoardItem,
  deleteBoardSession,
  deletePage,
  extractFieldFilters,
  getBoardMetrics,
  getItemById,
  getPageByIdOrSlug,
  listBoardItems,
  listBoardSessions,
  updateBoardItem,
  updatePage,
} from '../services/pagesService.js';
import { slugify } from '../utils/slug.js';
import type { BoardConfig, BoardTemplateId, PageType } from '../../shared/types.js';

export const workspacesRouter = Router();

workspacesRouter.use(requireUser);

const p = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '');

// List workspaces for current user
workspacesRouter.get('/', async (req, res) => {
  const workspaces = await getStore().listWorkspacesForUser(req.user!.id);
  res.json({ workspaces });
});

// Create workspace
workspacesRouter.post('/', async (req, res) => {
  const { name, description } = req.body as { name?: string; description?: string };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Nombre del espacio requerido' });
    return;
  }
  const workspace = await createWorkspaceForUser(req.user!.id, name, description ?? '');
  res.status(201).json({ workspace });
});

// Update workspace
workspacesRouter.patch('/:workspaceId', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const { name, description } = req.body as { name?: string; description?: string };
  const store = getStore();
  const existing = await store.getWorkspaceById(workspaceId);
  if (!existing) {
    res.status(404).json({ error: 'Espacio no encontrado' });
    return;
  }
  const nextName = name?.trim() || existing.name;
  const nextDesc = description !== undefined ? description.trim() : existing.description;
  const now = new Date().toISOString();

  await store.updateWorkspace(workspaceId, { name: nextName, description: nextDesc, updatedAt: now });

  res.json({
    workspace: {
      ...existing,
      name: nextName,
      description: nextDesc,
      role: req.workspaceRole,
      updatedAt: now,
    },
  });
});

// Delete workspace
workspacesRouter.delete('/:workspaceId', requireWorkspaceMember, async (req, res) => {
  await getStore().deleteWorkspace(p(req.params.workspaceId));
  res.json({ deleted: true });
});

// --- API KEYS ---
workspacesRouter.get('/:workspaceId/api-keys', requireWorkspaceMember, async (req, res) => {
  const rows = await getStore().listApiKeys(p(req.params.workspaceId));
  const apiKeys = rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspaceId,
    name: r.name,
    keyPrefix: r.keyPrefix,
    scopedPageIds: r.scopedPageIds,
    lastUsedAt: r.lastUsedAt,
    createdAt: r.createdAt,
    revokedAt: r.revokedAt,
  }));
  res.json({ apiKeys });
});

workspacesRouter.post('/:workspaceId/api-keys', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const { name, scopedPageIds } = req.body as {
    name?: string;
    scopedPageIds?: string[] | null;
  };
  if (!name || !name.trim()) {
    res.status(400).json({ error: 'Nombre de la API Key requerido' });
    return;
  }

  const store = getStore();
  const ws = await store.getWorkspaceById(workspaceId);
  if (!ws) {
    res.status(404).json({ error: 'Espacio no encontrado' });
    return;
  }

  const slugPart = slugify(ws.slug).replace(/-/g, '_').slice(0, 20) || 'ws';
  const randomPart = crypto.randomBytes(24).toString('base64url');
  const rawKey = `sk_${slugPart}_${randomPart}`;
  const keyHash = hashApiKey(rawKey);
  const keyPrefix = `${rawKey.slice(0, Math.min(rawKey.length, 18))}...${rawKey.slice(-4)}`;
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const cleanScoped =
    Array.isArray(scopedPageIds) && scopedPageIds.length > 0 ? scopedPageIds : null;

  await store.createApiKey({
    id,
    workspaceId,
    name: name.trim(),
    keyPrefix,
    keyHash,
    scopedPageIds: cleanScoped,
    lastUsedAt: null,
    createdBy: req.user!.id,
    createdAt: now,
    revokedAt: null,
  });

  res.status(201).json({
    apiKey: {
      id,
      workspaceId,
      name: name.trim(),
      keyPrefix,
      scopedPageIds: cleanScoped,
      lastUsedAt: null,
      createdAt: now,
      revokedAt: null,
    },
    plainKey: rawKey,
  });
});

workspacesRouter.delete('/:workspaceId/api-keys/:keyId', requireWorkspaceMember, async (req, res) => {
  const now = new Date().toISOString();
  const ok = await getStore().revokeApiKey(p(req.params.workspaceId), p(req.params.keyId), now);
  if (!ok) {
    res.status(404).json({ error: 'API Key no encontrada o ya revocada' });
    return;
  }
  res.json({ revoked: true, revokedAt: now });
});

// --- PAGES & TREE ---
workspacesRouter.get('/:workspaceId/tree', requireWorkspaceMember, async (req, res) => {
  const tree = await buildPageTree(p(req.params.workspaceId));
  res.json({ tree });
});

workspacesRouter.get('/:workspaceId/pages/:idOrSlug', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const idOrSlug = p(req.params.idOrSlug);
  const page = await getPageByIdOrSlug(workspaceId, idOrSlug);
  if (!page) {
    res.status(404).json({ error: 'Página no encontrada' });
    return;
  }
  const tree = await buildPageTree(workspaceId);
  const findNode = (nodes: typeof tree): (typeof tree)[number] | null => {
    for (const n of nodes) {
      if (n.id === page.id) return n;
      const found = findNode(n.children);
      if (found) return found;
    }
    return null;
  };
  const node = findNode(tree);

  res.json({
    page,
    children: node?.children ?? [],
    sessions: page.type === 'board' ? await listBoardSessions(workspaceId, page) : undefined,
  });
});

workspacesRouter.post('/:workspaceId/pages', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const { title, type, parentId, slug, icon, contentMarkdown, template, boardConfig } = req.body as {
    title?: string;
    type?: PageType;
    parentId?: string | null;
    slug?: string;
    icon?: string;
    contentMarkdown?: string;
    template?: BoardTemplateId;
    boardConfig?: BoardConfig;
  };

  if (!title || !title.trim()) {
    res.status(400).json({ error: 'Título requerido' });
    return;
  }
  if (!type || !['hub', 'doc', 'board'].includes(type)) {
    res.status(400).json({ error: 'Tipo de página inválido (hub | doc | board)' });
    return;
  }

  try {
    const page = await createPage(workspaceId, {
      title,
      type,
      parentId,
      slug,
      icon,
      contentMarkdown,
      template,
      boardConfig,
    });
    res.status(201).json({ page });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando página' });
  }
});

workspacesRouter.patch('/:workspaceId/pages/:idOrSlug', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const idOrSlug = p(req.params.idOrSlug);
  try {
    const updated = await updatePage(workspaceId, idOrSlug, req.body);
    if (!updated) {
      res.status(404).json({ error: 'Página no encontrada' });
      return;
    }
    res.json({ page: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando página' });
  }
});

workspacesRouter.delete('/:workspaceId/pages/:idOrSlug', requireWorkspaceMember, async (req, res) => {
  const ok = await deletePage(p(req.params.workspaceId), p(req.params.idOrSlug));
  if (!ok) {
    res.status(404).json({ error: 'Página no encontrada' });
    return;
  }
  res.json({ deleted: true });
});

workspacesRouter.post('/:workspaceId/pages/reorder', requireWorkspaceMember, async (req, res) => {
  const { orderedIds, parentId } = req.body as {
    orderedIds?: string[];
    parentId?: string | null;
  };
  if (!Array.isArray(orderedIds)) {
    res.status(400).json({ error: 'orderedIds debe ser un arreglo' });
    return;
  }
  await getStore().reorderPages(p(req.params.workspaceId), orderedIds, parentId ?? null);
  res.json({ reordered: true });
});

// --- BOARD SESSIONS & ITEMS (UI) ---
workspacesRouter.get('/:workspaceId/boards/:boardId/sessions', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const board = await getPageByIdOrSlug(workspaceId, p(req.params.boardId));
  if (!board || board.type !== 'board') {
    res.status(404).json({ error: 'Tablero no encontrado' });
    return;
  }
  res.json({ sessions: await listBoardSessions(workspaceId, board) });
});

workspacesRouter.post('/:workspaceId/boards/:boardId/sessions', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const board = await getPageByIdOrSlug(workspaceId, p(req.params.boardId));
  if (!board || board.type !== 'board') {
    res.status(404).json({ error: 'Tablero no encontrado' });
    return;
  }
  const session = await createBoardSession(workspaceId, board, req.body ?? {});
  res.status(201).json({ session });
});

workspacesRouter.delete(
  '/:workspaceId/boards/:boardId/sessions/:sessionId',
  requireWorkspaceMember,
  async (req, res) => {
    const ok = await deleteBoardSession(
      p(req.params.workspaceId),
      p(req.params.boardId),
      p(req.params.sessionId)
    );
    if (!ok) {
      res.status(404).json({ error: 'Sesión no encontrada' });
      return;
    }
    res.json({ deleted: true });
  }
);

workspacesRouter.get('/:workspaceId/boards/:boardId/items', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const board = await getPageByIdOrSlug(workspaceId, p(req.params.boardId));
  if (!board || board.type !== 'board') {
    res.status(404).json({ error: 'Tablero no encontrado' });
    return;
  }
  const { status, category, sessionId, q, includeBody, limit, offset } = req.query as Record<
    string,
    string | undefined
  >;
  const result = await listBoardItems(workspaceId, board, {
    status,
    category,
    sessionId,
    q,
    fieldFilters: extractFieldFilters(req.query as Record<string, unknown>),
    includeBody: includeBody !== 'false',
    limit: limit ? Number(limit) : undefined,
    offset: offset ? Number(offset) : undefined,
  });
  res.json(result);
});

workspacesRouter.post('/:workspaceId/boards/:boardId/items', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const board = await getPageByIdOrSlug(workspaceId, p(req.params.boardId));
  if (!board || board.type !== 'board') {
    res.status(404).json({ error: 'Tablero no encontrado' });
    return;
  }
  try {
    const result = await createBoardItem(workspaceId, board, req.body);
    if (result.skippedDuplicate) {
      res.status(200).json({ skipped: true, duplicate: result.skippedDuplicate });
      return;
    }
    res.status(201).json({ item: result.item });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error creando ítem' });
  }
});

workspacesRouter.get('/:workspaceId/boards/:boardId/metrics', requireWorkspaceMember, async (req, res) => {
  const workspaceId = p(req.params.workspaceId);
  const board = await getPageByIdOrSlug(workspaceId, p(req.params.boardId));
  if (!board || board.type !== 'board') {
    res.status(404).json({ error: 'Tablero no encontrado' });
    return;
  }
  const metrics = await getBoardMetrics(
    workspaceId,
    board,
    extractFieldFilters(req.query as Record<string, unknown>)
  );
  res.json(metrics);
});

workspacesRouter.get('/:workspaceId/items/:itemId', requireWorkspaceMember, async (req, res) => {
  const item = await getItemById(p(req.params.workspaceId), p(req.params.itemId));
  if (!item) {
    res.status(404).json({ error: 'Ítem no encontrado' });
    return;
  }
  res.json({ item });
});

workspacesRouter.patch('/:workspaceId/items/:itemId', requireWorkspaceMember, async (req, res) => {
  try {
    const item = await updateBoardItem(p(req.params.workspaceId), p(req.params.itemId), req.body);
    if (!item) {
      res.status(404).json({ error: 'Ítem no encontrado' });
      return;
    }
    res.json({ item });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Error actualizando ítem' });
  }
});

workspacesRouter.delete('/:workspaceId/items/:itemId', requireWorkspaceMember, async (req, res) => {
  const ok = await deleteBoardItem(p(req.params.workspaceId), p(req.params.itemId));
  if (!ok) {
    res.status(404).json({ error: 'Ítem no encontrado' });
    return;
  }
  res.json({ deleted: true });
});
