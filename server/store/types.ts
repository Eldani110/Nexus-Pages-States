import type { BoardConfig, PageType } from '../../shared/types.js';

export interface StoredUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: 'admin' | 'member';
  createdAt: string;
}

export interface StoredWorkspace {
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredMembership {
  workspaceId: string;
  userId: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
}

export interface StoredApiKey {
  id: string;
  workspaceId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopedPageIds: string[] | null;
  lastUsedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  revokedAt: string | null;
}

export interface StoredPage {
  id: string;
  workspaceId: string;
  parentId: string | null;
  slug: string;
  type: PageType;
  title: string;
  icon: string;
  sortOrder: number;
  contentMarkdown: string;
  boardConfig: BoardConfig | null;
  createdAt: string;
  updatedAt: string;
}

export interface StoredSession {
  id: string;
  workspaceId: string;
  boardId: string;
  title: string;
  date: string;
  area: string;
  externalRunId: string | null;
  notes: string;
  sequenceNum: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoredItem {
  id: string;
  workspaceId: string;
  boardId: string;
  sessionId: string | null;
  title: string;
  normalizedTitle: string;
  statusId: string;
  fields: Record<string, unknown>;
  bodyMarkdown: string;
  rejectionReason: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface DataStore {
  readonly provider: 'firestore' | 'sqlite';
  readonly targetInfo: string;

  init(): Promise<void>;
  healthCheck(): Promise<void>;

  // Users
  countUsers(): Promise<number>;
  getUserByEmail(email: string): Promise<StoredUser | null>;
  getUserById(id: string): Promise<StoredUser | null>;
  listUsers(): Promise<StoredUser[]>;
  createUser(user: StoredUser): Promise<void>;

  // Workspaces & Memberships
  getWorkspaceBySlug(slug: string): Promise<StoredWorkspace | null>;
  getWorkspaceById(id: string): Promise<StoredWorkspace | null>;
  listWorkspacesForUser(userId: string): Promise<Array<StoredWorkspace & { role: 'owner' | 'admin' | 'member' }>>;
  getWorkspaceMembership(workspaceId: string, userId: string): Promise<StoredMembership | null>;
  createWorkspace(ws: StoredWorkspace, ownerMembership: StoredMembership): Promise<void>;
  updateWorkspace(workspaceId: string, patch: { name: string; description: string; updatedAt: string }): Promise<void>;
  deleteWorkspace(workspaceId: string): Promise<void>;

  // API Keys
  listApiKeys(workspaceId: string): Promise<StoredApiKey[]>;
  getApiKeyByHash(keyHash: string): Promise<StoredApiKey | null>;
  createApiKey(apiKey: StoredApiKey): Promise<void>;
  touchApiKey(keyId: string, lastUsedAt: string): Promise<void>;
  revokeApiKey(workspaceId: string, keyId: string, revokedAt: string): Promise<boolean>;

  // Pages
  listWorkspacePages(workspaceId: string): Promise<StoredPage[]>;
  getPageById(workspaceId: string, pageId: string): Promise<StoredPage | null>;
  getPageByIdOrSlug(workspaceId: string, idOrSlug: string): Promise<StoredPage | null>;
  pageSlugExists(workspaceId: string, slug: string, excludePageId?: string): Promise<boolean>;
  createPage(page: StoredPage): Promise<void>;
  updatePage(page: StoredPage): Promise<void>;
  deletePagesByIds(workspaceId: string, pageIds: string[]): Promise<void>;
  reorderPages(workspaceId: string, orderedIds: string[], parentId: string | null): Promise<void>;

  // Sessions
  listBoardSessions(workspaceId: string, boardId: string): Promise<StoredSession[]>;
  getSessionById(workspaceId: string, boardId: string, sessionId: string): Promise<StoredSession | null>;
  createBoardSession(session: StoredSession): Promise<void>;
  deleteBoardSession(workspaceId: string, boardId: string, sessionId: string): Promise<boolean>;

  // Items
  listWorkspaceItems(workspaceId: string): Promise<StoredItem[]>;
  listBoardItems(workspaceId: string, boardId: string): Promise<StoredItem[]>;
  getItemById(workspaceId: string, itemId: string): Promise<StoredItem | null>;
  createBoardItem(item: StoredItem): Promise<void>;
  createBoardItemsBatch(items: StoredItem[]): Promise<void>;
  updateBoardItem(item: StoredItem): Promise<void>;
  deleteBoardItem(workspaceId: string, itemId: string): Promise<boolean>;
}
