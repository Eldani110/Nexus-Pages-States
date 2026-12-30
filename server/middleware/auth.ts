import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { getStore } from '../store/index.js';
import { getDescendantPageIds } from '../services/pagesService.js';

const JWT_SECRET =
  process.env.JWT_SECRET || 'nexus-pages-states-dev-secret-change-in-production';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
}

export interface ApiKeyContext {
  id: string;
  workspaceId: string;
  name: string;
  scopedPageIds: string[] | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      apiKey?: ApiKeyContext;
      workspaceRole?: 'owner' | 'admin' | 'member';
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    const payload = jwt.verify(token, JWT_SECRET) as { sub: string };
    const userRow = await getStore().getUserById(payload.sub);
    if (!userRow) {
      res.status(401).json({ error: 'User not found' });
      return;
    }
    req.user = {
      id: userRow.id,
      email: userRow.email,
      name: userRow.name,
      role: userRow.role,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export async function requireWorkspaceMember(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = req.user;
  const rawWsId = req.params.workspaceId;
  const workspaceId = Array.isArray(rawWsId) ? rawWsId[0] : rawWsId;
  if (!user || !workspaceId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const membership = await getStore().getWorkspaceMembership(workspaceId, user.id);
  if (!membership) {
    res.status(403).json({ error: 'Access denied to this workspace' });
    return;
  }
  req.workspaceRole = membership.role;
  next();
}

export async function requireApiKey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  let rawKey = '';
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawKey = authHeader.slice(7).trim();
  } else if (typeof req.headers['x-api-key'] === 'string') {
    rawKey = req.headers['x-api-key'].trim();
  }

  if (!rawKey) {
    res.status(401).json({
      error: 'Missing API key. Pass Authorization: Bearer <API_KEY> or X-API-Key: <API_KEY>',
    });
    return;
  }

  const keyHash = hashApiKey(rawKey);
  const row = await getStore().getApiKeyByHash(keyHash);
  if (!row || row.revokedAt) {
    res.status(401).json({ error: 'Invalid or revoked API key' });
    return;
  }

  getStore()
    .touchApiKey(row.id, new Date().toISOString())
    .catch(() => {});

  req.apiKey = {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    scopedPageIds: row.scopedPageIds && row.scopedPageIds.length > 0 ? row.scopedPageIds : null,
  };
  next();
}

export async function getAllowedPageIdsForApiKey(
  apiKey: ApiKeyContext
): Promise<Set<string> | null> {
  if (!apiKey.scopedPageIds || apiKey.scopedPageIds.length === 0) {
    return null;
  }
  return getDescendantPageIds(apiKey.workspaceId, apiKey.scopedPageIds);
}

export async function isPageAllowedByApiKey(
  apiKey: ApiKeyContext,
  pageId: string
): Promise<boolean> {
  const allowed = await getAllowedPageIdsForApiKey(apiKey);
  if (!allowed) return true;
  return allowed.has(pageId);
}
