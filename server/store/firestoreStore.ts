import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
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

export const DEFAULT_FIREBASE_PROJECT_ID = 'nexus-pages-states-1eafe';

function initFirebaseAdmin(): Firestore {
  const projectId = process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;

  if (getApps().length === 0) {
    const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (rawServiceAccount) {
      const parsed = JSON.parse(rawServiceAccount) as Record<string, string>;
      initializeApp({
        credential: cert(parsed),
        projectId: parsed.project_id || projectId,
      });
    } else {
      initializeApp({
        credential: applicationDefault(),
        projectId,
      });
    }
  }

  const firestore = getFirestore();
  firestore.settings({ ignoreUndefinedProperties: true });
  return firestore;
}

export class FirestoreStore implements DataStore {
  readonly provider = 'firestore' as const;
  readonly targetInfo: string;
  private db: Firestore;

  constructor() {
    const projectId = process.env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT_ID;
    this.targetInfo = `firestore:${projectId}`;
    this.db = initFirebaseAdmin();
  }

  async init(): Promise<void> {
    // Firestore is schemaless; collections are created automatically on first write.
  }

  async healthCheck(): Promise<void> {
    await this.db.collection('_health').limit(1).get();
  }

  // --- Users ---
  async countUsers(): Promise<number> {
    const snap = await this.db.collection('users').count().get();
    return snap.data().count;
  }

  async getUserByEmail(email: string): Promise<StoredUser | null> {
    const snap = await this.db.collection('users').where('email', '==', email).limit(1).get();
    if (snap.empty) return null;
    return snap.docs[0].data() as StoredUser;
  }

  async getUserById(id: string): Promise<StoredUser | null> {
    const doc = await this.db.collection('users').doc(id).get();
    return doc.exists ? (doc.data() as StoredUser) : null;
  }

  async listUsers(): Promise<StoredUser[]> {
    const snap = await this.db.collection('users').get();
    return snap.docs
      .map((d) => d.data() as StoredUser)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async createUser(user: StoredUser): Promise<void> {
    await this.db.collection('users').doc(user.id).set(user);
  }

  // --- Workspaces & Memberships ---
  async getWorkspaceBySlug(slug: string): Promise<StoredWorkspace | null> {
    const snap = await this.db.collection('workspaces').where('slug', '==', slug).limit(1).get();
    if (snap.empty) return null;
    return snap.docs[0].data() as StoredWorkspace;
  }

  async getWorkspaceById(id: string): Promise<StoredWorkspace | null> {
    const doc = await this.db.collection('workspaces').doc(id).get();
    return doc.exists ? (doc.data() as StoredWorkspace) : null;
  }

  async listWorkspacesForUser(
    userId: string
  ): Promise<Array<StoredWorkspace & { role: 'owner' | 'admin' | 'member' }>> {
    const memSnap = await this.db
      .collection('workspace_members')
      .where('userId', '==', userId)
      .get();
    if (memSnap.empty) return [];

    const roleMap = new Map<string, 'owner' | 'admin' | 'member'>();
    const wsIds: string[] = [];
    for (const d of memSnap.docs) {
      const m = d.data() as StoredMembership;
      roleMap.set(m.workspaceId, m.role);
      wsIds.push(m.workspaceId);
    }

    const docs = await Promise.all(
      wsIds.map((id) => this.db.collection('workspaces').doc(id).get())
    );
    const results: Array<StoredWorkspace & { role: 'owner' | 'admin' | 'member' }> = [];
    for (const doc of docs) {
      if (!doc.exists) continue;
      const ws = doc.data() as StoredWorkspace;
      results.push({ ...ws, role: roleMap.get(ws.id) ?? 'member' });
    }
    return results.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async getWorkspaceMembership(workspaceId: string, userId: string): Promise<StoredMembership | null> {
    const doc = await this.db
      .collection('workspace_members')
      .doc(`${workspaceId}_${userId}`)
      .get();
    return doc.exists ? (doc.data() as StoredMembership) : null;
  }

  async createWorkspace(ws: StoredWorkspace, ownerMembership: StoredMembership): Promise<void> {
    const batch = this.db.batch();
    batch.set(this.db.collection('workspaces').doc(ws.id), ws);
    batch.set(
      this.db.collection('workspace_members').doc(`${ownerMembership.workspaceId}_${ownerMembership.userId}`),
      ownerMembership
    );
    await batch.commit();
  }

  async updateWorkspace(
    workspaceId: string,
    patch: { name: string; description: string; updatedAt: string }
  ): Promise<void> {
    await this.db.collection('workspaces').doc(workspaceId).update(patch);
  }

  private async deleteQueryDocs(collectionName: string, field: string, value: string): Promise<void> {
    const snap = await this.db.collection(collectionName).where(field, '==', value).get();
    if (snap.empty) return;
    const chunks = [];
    for (let i = 0; i < snap.docs.length; i += 400) {
      chunks.push(snap.docs.slice(i, i + 400));
    }
    for (const chunk of chunks) {
      const batch = this.db.batch();
      for (const doc of chunk) batch.delete(doc.ref);
      await batch.commit();
    }
  }

  async deleteWorkspace(workspaceId: string): Promise<void> {
    await Promise.all([
      this.deleteQueryDocs('board_items', 'workspaceId', workspaceId),
      this.deleteQueryDocs('board_sessions', 'workspaceId', workspaceId),
      this.deleteQueryDocs('pages', 'workspaceId', workspaceId),
      this.deleteQueryDocs('api_keys', 'workspaceId', workspaceId),
      this.deleteQueryDocs('workspace_members', 'workspaceId', workspaceId),
    ]);
    await this.db.collection('workspaces').doc(workspaceId).delete();
  }

  // --- API Keys ---
  async listApiKeys(workspaceId: string): Promise<StoredApiKey[]> {
    const snap = await this.db
      .collection('api_keys')
      .where('workspaceId', '==', workspaceId)
      .get();
    return snap.docs
      .map((d) => d.data() as StoredApiKey)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getApiKeyByHash(keyHash: string): Promise<StoredApiKey | null> {
    const snap = await this.db
      .collection('api_keys')
      .where('keyHash', '==', keyHash)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as StoredApiKey;
  }

  async createApiKey(apiKey: StoredApiKey): Promise<void> {
    await this.db.collection('api_keys').doc(apiKey.id).set(apiKey);
  }

  async touchApiKey(keyId: string, lastUsedAt: string): Promise<void> {
    await this.db.collection('api_keys').doc(keyId).update({ lastUsedAt });
  }

  async revokeApiKey(workspaceId: string, keyId: string, revokedAt: string): Promise<boolean> {
    const ref = this.db.collection('api_keys').doc(keyId);
    const doc = await ref.get();
    if (!doc.exists) return false;
    const data = doc.data() as StoredApiKey;
    if (data.workspaceId !== workspaceId || data.revokedAt) return false;
    await ref.update({ revokedAt });
    return true;
  }

  // --- Pages ---
  async listWorkspacePages(workspaceId: string): Promise<StoredPage[]> {
    const snap = await this.db
      .collection('pages')
      .where('workspaceId', '==', workspaceId)
      .get();
    return snap.docs
      .map((d) => d.data() as StoredPage)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
  }

  async getPageById(workspaceId: string, pageId: string): Promise<StoredPage | null> {
    const doc = await this.db.collection('pages').doc(pageId).get();
    if (!doc.exists) return null;
    const page = doc.data() as StoredPage;
    return page.workspaceId === workspaceId ? page : null;
  }

  async getPageByIdOrSlug(workspaceId: string, idOrSlug: string): Promise<StoredPage | null> {
    const byId = await this.getPageById(workspaceId, idOrSlug);
    if (byId) return byId;
    const snap = await this.db
      .collection('pages')
      .where('workspaceId', '==', workspaceId)
      .where('slug', '==', idOrSlug)
      .limit(1)
      .get();
    if (snap.empty) return null;
    return snap.docs[0].data() as StoredPage;
  }

  async pageSlugExists(
    workspaceId: string,
    slug: string,
    excludePageId?: string
  ): Promise<boolean> {
    const snap = await this.db
      .collection('pages')
      .where('workspaceId', '==', workspaceId)
      .where('slug', '==', slug)
      .get();
    return snap.docs.some((d) => d.id !== excludePageId);
  }

  async createPage(page: StoredPage): Promise<void> {
    await this.db.collection('pages').doc(page.id).set(page);
  }

  async updatePage(page: StoredPage): Promise<void> {
    await this.db.collection('pages').doc(page.id).set(page);
  }

  async deletePagesByIds(workspaceId: string, pageIds: string[]): Promise<void> {
    for (const pid of pageIds) {
      await Promise.all([
        this.deleteQueryDocs('board_items', 'boardId', pid),
        this.deleteQueryDocs('board_sessions', 'boardId', pid),
      ]);
      const ref = this.db.collection('pages').doc(pid);
      const doc = await ref.get();
      if (doc.exists && (doc.data() as StoredPage).workspaceId === workspaceId) {
        await ref.delete();
      }
    }
  }

  async reorderPages(
    workspaceId: string,
    orderedIds: string[],
    parentId: string | null
  ): Promise<void> {
    const batch = this.db.batch();
    for (let i = 0; i < orderedIds.length; i++) {
      const ref = this.db.collection('pages').doc(orderedIds[i]);
      const doc = await ref.get();
      if (doc.exists && (doc.data() as StoredPage).workspaceId === workspaceId) {
        batch.update(ref, { sortOrder: i, parentId });
      }
    }
    await batch.commit();
  }

  // --- Sessions ---
  async listBoardSessions(workspaceId: string, boardId: string): Promise<StoredSession[]> {
    const snap = await this.db
      .collection('board_sessions')
      .where('boardId', '==', boardId)
      .get();
    return snap.docs
      .map((d) => d.data() as StoredSession)
      .filter((s) => s.workspaceId === workspaceId)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          b.sequenceNum - a.sequenceNum ||
          b.createdAt.localeCompare(a.createdAt)
      );
  }

  async getSessionById(
    workspaceId: string,
    boardId: string,
    sessionId: string
  ): Promise<StoredSession | null> {
    const doc = await this.db.collection('board_sessions').doc(sessionId).get();
    if (!doc.exists) return null;
    const s = doc.data() as StoredSession;
    return s.workspaceId === workspaceId && s.boardId === boardId ? s : null;
  }

  async createBoardSession(session: StoredSession): Promise<void> {
    await this.db.collection('board_sessions').doc(session.id).set(session);
  }

  async deleteBoardSession(
    workspaceId: string,
    boardId: string,
    sessionId: string
  ): Promise<boolean> {
    const existing = await this.getSessionById(workspaceId, boardId, sessionId);
    if (!existing) return false;

    // Detach items from deleted session
    const itemsSnap = await this.db
      .collection('board_items')
      .where('sessionId', '==', sessionId)
      .get();
    if (!itemsSnap.empty) {
      const batch = this.db.batch();
      for (const d of itemsSnap.docs) {
        batch.update(d.ref, { sessionId: null });
      }
      await batch.commit();
    }

    await this.db.collection('board_sessions').doc(sessionId).delete();
    return true;
  }

  // --- Items ---
  async listWorkspaceItems(workspaceId: string): Promise<StoredItem[]> {
    const snap = await this.db
      .collection('board_items')
      .where('workspaceId', '==', workspaceId)
      .get();
    return snap.docs.map((d) => d.data() as StoredItem);
  }

  async listBoardItems(workspaceId: string, boardId: string): Promise<StoredItem[]> {
    const snap = await this.db
      .collection('board_items')
      .where('boardId', '==', boardId)
      .get();
    return snap.docs
      .map((d) => d.data() as StoredItem)
      .filter((i) => i.workspaceId === workspaceId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.sortOrder - b.sortOrder);
  }

  async getItemById(workspaceId: string, itemId: string): Promise<StoredItem | null> {
    const doc = await this.db.collection('board_items').doc(itemId).get();
    if (!doc.exists) return null;
    const item = doc.data() as StoredItem;
    return item.workspaceId === workspaceId ? item : null;
  }

  async createBoardItem(item: StoredItem): Promise<void> {
    await this.db.collection('board_items').doc(item.id).set(item);
  }

  async createBoardItemsBatch(items: StoredItem[]): Promise<void> {
    for (let i = 0; i < items.length; i += 400) {
      const chunk = items.slice(i, i + 400);
      const batch = this.db.batch();
      for (const item of chunk) {
        batch.set(this.db.collection('board_items').doc(item.id), item);
      }
      await batch.commit();
    }
  }

  async updateBoardItem(item: StoredItem): Promise<void> {
    await this.db.collection('board_items').doc(item.id).set(item);
  }

  async deleteBoardItem(workspaceId: string, itemId: string): Promise<boolean> {
    const existing = await this.getItemById(workspaceId, itemId);
    if (!existing) return false;
    await this.db.collection('board_items').doc(itemId).delete();
    return true;
  }
}
