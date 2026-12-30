import { Router } from 'express';
import {
  getAllowedPageIdsForApiKey,
  isPageAllowedByApiKey,
  requireApiKey,
} from '../middleware/auth.js';
import {
  batchCreateBoardItems,
  buildPageTree,
  checkBoardDuplicates,
  createBoardItem,
  createBoardSession,
  createPage,
  deleteBoardItem,
  deletePage,
  extractFieldFilters,
  getBoardMetrics,
  getBoardSummary,
  getItemById,
  getPageByIdOrSlug,
  listBoardItems,
  listBoardSessions,
  updateBoardItem,
  updatePage,
} from '../services/pagesService.js';
import { buildOpenApiSpec } from '../openapi.js';
import type { BoardConfig, BoardTemplateId, PageType } from '../../shared/types.js';

export const v1Router = Router();

const p = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? '' : v ?? '');

// OpenAPI 3.0 spec
v1Router.get('/openapi.json', (req, res) => {
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = req.headers.host || `localhost:${process.env.PORT || 4100}`;
  res.json(buildOpenApiSpec(`${proto}://${host}`));
});

v1Router.use(requireApiKey);

v1Router.get('/tree', async (req, res) => {
  const apiKey = req.apiKey!;
  const allowedIds = await getAllowedPageIdsForApiKey(apiKey);
  const tree = await buildPageTree(apiKey.workspaceId, allowedIds);
  res.json({ workspaceId: apiKey.workspaceId, tree });
});

v1Router.get('/pages/:idOrSlug', async (req, res) => {
  const apiKey = req.apiKey!;
  const page = await getPageByIdOrSlug(apiKey.workspaceId, p(req.params.idOrSlug));
  if (!page || !(await isPageAllowedByApiKey(apiKey, page.id))) {
    res.status(404).json({ error: 'Page not found' });
    return;
  }

  if (page.type === 'hub') {
    const allowedIds = await getAllowedPageIdsForApiKey(apiKey);
    const tree = await buildPageTree(apiKey.workspaceId, allowedIds);
    const findNode = (nodes: typeof tree): (typeof tree)[number] | null => {
      for (const n of nodes) {
        if (n.id === page.id) return n;
        const found = findNode(n.children);
        if (found) return found;
      }
      return null;
    };
    const node = findNode(tree);
    res.json({ page, children: node?.children ?? [] });
    return;
  }

  if (page.type === 'board') {
    const [sessions, metrics] = await Promise.all([
      listBoardSessions(apiKey.workspaceId, page),
      getBoardMetrics(apiKey.workspaceId, page),
    ]);
    res.json({ page, sessions, metrics });
    return;
  }

  res.json({ page });
});

v1Router.post('/pages', async (req, res) => {
  const apiKey = req.apiKey!;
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

  if (apiKey.scopedPageIds && apiKey.scopedPageIds.length > 0) {
    if (!parentId || !(await isPageAllowedByApiKey(apiKey, parentId))) {
      res.status(403).json({
        error: 'API key is scoped and cannot create pages outside allowed parents',
      });
      return;
    }
  }

  if (!title || !title.trim()) {
    res.status(400).json({ error: 'title is required' });
    return;
  }
  if (!type || !['hub', 'doc', 'board'].includes(type)) {
    res.status(400).json({ error: 'type must be hub, doc, or board' });
    return;
  }

  try {
    const page = await createPage(apiKey.workspaceId, {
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
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create page' });
  }
});

v1Router.patch('/pages/:idOrSlug', async (req, res) => {
  const apiKey = req.apiKey!;
  const existing = await getPageByIdOrSlug(apiKey.workspaceId, p(req.params.idOrSlug));
  if (!existing || !(await isPageAllowedByApiKey(apiKey, existing.id))) {
    res.status(404).json({ error: 'Page not found' });
    return;
  }
  try {
    const page = await updatePage(apiKey.workspaceId, existing.id, req.body);
    res.json({ page });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update page' });
  }
});

v1Router.delete('/pages/:idOrSlug', async (req, res) => {
  const apiKey = req.apiKey!;
  const existing = await getPageByIdOrSlug(apiKey.workspaceId, p(req.params.idOrSlug));
  if (!existing || !(await isPageAllowedByApiKey(apiKey, existing.id))) {
    res.status(404).json({ error: 'Page not found' });
    return;
  }
  await deletePage(apiKey.workspaceId, existing.id);
  res.json({ deleted: true, id: existing.id });
});

async function resolveScopedBoard(
  workspaceId: string,
  apiKey: NonNullable<Express.Request['apiKey']>,
  idOrSlug: string
) {
  const board = await getPageByIdOrSlug(workspaceId, idOrSlug);
  if (!board || board.type !== 'board' || !(await isPageAllowedByApiKey(apiKey, board.id))) {
    return null;
  }
  return board;
}

v1Router.get('/boards/:idOrSlug/summary', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }

  const { status, category, sessionId, q, limit } = req.query as Record<string, string | undefined>;
  const summary = await getBoardSummary(apiKey.workspaceId, board, {
    status,
    category,
    sessionId,
    q,
    fieldFilters: extractFieldFilters(req.query as Record<string, unknown>),
    limit: limit ? Number(limit) : 500,
  });
  res.json(summary);
});

v1Router.post('/boards/:idOrSlug/check-duplicates', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }

  const { candidates, fieldFilter } = req.body as {
    candidates?: string[];
    fieldFilter?: Record<string, string>;
  };

  if (!Array.isArray(candidates)) {
    res.status(400).json({ error: 'candidates must be an array of strings' });
    return;
  }

  const results = await checkBoardDuplicates(
    apiKey.workspaceId,
    board,
    candidates.map((c) => String(c)),
    fieldFilter
  );

  res.json({
    boardId: board.id,
    boardSlug: board.slug,
    checked: results.length,
    duplicatesCount: results.filter((r) => r.isDuplicate).length,
    similarCount: results.filter((r) => r.isSimilar).length,
    results,
  });
});

v1Router.get('/boards/:idOrSlug/sessions', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }
  const sessions = await listBoardSessions(apiKey.workspaceId, board);
  res.json({ boardId: board.id, sessions });
});

v1Router.post('/boards/:idOrSlug/sessions', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }
  const session = await createBoardSession(apiKey.workspaceId, board, req.body ?? {});
  res.status(201).json({ session });
});

v1Router.get('/boards/:idOrSlug/items', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }

  const { status, category, sessionId, q, includeBody, limit, offset } = req.query as Record<
    string,
    string | undefined
  >;

  const result = await listBoardItems(apiKey.workspaceId, board, {
    status,
    category,
    sessionId,
    q,
    fieldFilters: extractFieldFilters(req.query as Record<string, unknown>),
    includeBody: includeBody !== 'false',
    limit: limit ? Number(limit) : undefined,
    offset: offset ? Number(offset) : undefined,
  });
  res.json({ boardId: board.id, ...result });
});

v1Router.post('/boards/:idOrSlug/items', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }

  try {
    const result = await createBoardItem(apiKey.workspaceId, board, req.body ?? {});
    if (result.skippedDuplicate) {
      res.status(200).json({ skipped: true, duplicate: result.skippedDuplicate });
      return;
    }
    res.status(201).json({ item: result.item });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create item' });
  }
});

v1Router.post('/boards/:idOrSlug/items/batch', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }

  const body = req.body as {
    sessionId?: string | null;
    sessionTitle?: string;
    sessionDate?: string;
    sessionArea?: string;
    externalRunId?: string;
    sessionNotes?: string;
    autoCreateSession?: boolean;
    dedupe?: boolean;
    items?: Array<{
      title: string;
      status?: string;
      fields?: Record<string, unknown>;
      bodyMarkdown?: string;
      rejectionReason?: string | null;
    }>;
  };

  if (!Array.isArray(body?.items)) {
    res.status(400).json({ error: 'items must be an array' });
    return;
  }

  try {
    const result = await batchCreateBoardItems(apiKey.workspaceId, board, {
      ...body,
      items: body.items,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to batch create items' });
  }
});

v1Router.get('/items/:id', async (req, res) => {
  const apiKey = req.apiKey!;
  const item = await getItemById(apiKey.workspaceId, p(req.params.id));
  if (!item || !(await isPageAllowedByApiKey(apiKey, item.boardId))) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  res.json({ item });
});

v1Router.patch('/items/:id', async (req, res) => {
  const apiKey = req.apiKey!;
  const existing = await getItemById(apiKey.workspaceId, p(req.params.id));
  if (!existing || !(await isPageAllowedByApiKey(apiKey, existing.boardId))) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  try {
    const item = await updateBoardItem(apiKey.workspaceId, existing.id, req.body ?? {});
    res.json({ item });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update item' });
  }
});

v1Router.delete('/items/:id', async (req, res) => {
  const apiKey = req.apiKey!;
  const existing = await getItemById(apiKey.workspaceId, p(req.params.id));
  if (!existing || !(await isPageAllowedByApiKey(apiKey, existing.boardId))) {
    res.status(404).json({ error: 'Item not found' });
    return;
  }
  await deleteBoardItem(apiKey.workspaceId, existing.id);
  res.json({ deleted: true, id: existing.id });
});

v1Router.get('/boards/:idOrSlug/metrics', async (req, res) => {
  const apiKey = req.apiKey!;
  const board = await resolveScopedBoard(apiKey.workspaceId, apiKey, p(req.params.idOrSlug));
  if (!board) {
    res.status(404).json({ error: 'Board not found' });
    return;
  }
  const metrics = await getBoardMetrics(
    apiKey.workspaceId,
    board,
    extractFieldFilters(req.query as Record<string, unknown>)
  );
  res.json(metrics);
});
