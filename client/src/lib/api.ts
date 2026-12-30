import type {
  ApiKeyDTO,
  BoardConfig,
  BoardItemDTO,
  BoardMetricsDTO,
  BoardSessionDTO,
  BoardTemplateId,
  PageDTO,
  PageTreeNode,
  PageType,
  UserDTO,
  WorkspaceDTO,
} from '@shared/types';

const TOKEN_KEY = 'nps_auth_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Error de red' };
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  // Auth
  setupStatus: () => request<{ hasUsers: boolean }>('/api/auth/setup-status'),
  register: (payload: { email: string; password: string; name?: string; workspaceName?: string }) =>
    request<{ token: string; user: UserDTO; workspace: WorkspaceDTO }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: UserDTO }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => request<{ user: UserDTO; workspaces: WorkspaceDTO[] }>('/api/auth/me'),
  listUsers: () => request<{ users: UserDTO[] }>('/api/auth/users'),
  createUser: (payload: { email: string; password: string; name?: string; role?: 'admin' | 'member' }) =>
    request<{ user: UserDTO }>('/api/auth/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Workspaces
  listWorkspaces: () => request<{ workspaces: WorkspaceDTO[] }>('/api/workspaces'),
  createWorkspace: (payload: { name: string; description?: string }) =>
    request<{ workspace: WorkspaceDTO }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateWorkspace: (workspaceId: string, payload: { name?: string; description?: string }) =>
    request<{ workspace: WorkspaceDTO }>(`/api/workspaces/${workspaceId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteWorkspace: (workspaceId: string) =>
    request<{ deleted: boolean }>(`/api/workspaces/${workspaceId}`, { method: 'DELETE' }),

  // API Keys
  listApiKeys: (workspaceId: string) =>
    request<{ apiKeys: ApiKeyDTO[] }>(`/api/workspaces/${workspaceId}/api-keys`),
  createApiKey: (workspaceId: string, payload: { name: string; scopedPageIds?: string[] | null }) =>
    request<{ apiKey: ApiKeyDTO; plainKey: string }>(`/api/workspaces/${workspaceId}/api-keys`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  revokeApiKey: (workspaceId: string, keyId: string) =>
    request<{ revoked: boolean }>(`/api/workspaces/${workspaceId}/api-keys/${keyId}`, {
      method: 'DELETE',
    }),

  // Tree & Pages
  getTree: (workspaceId: string) =>
    request<{ tree: PageTreeNode[] }>(`/api/workspaces/${workspaceId}/tree`),
  getPage: (workspaceId: string, idOrSlug: string) =>
    request<{ page: PageDTO; children: PageTreeNode[]; sessions?: BoardSessionDTO[] }>(
      `/api/workspaces/${workspaceId}/pages/${idOrSlug}`
    ),
  createPage: (
    workspaceId: string,
    payload: {
      title: string;
      type: PageType;
      parentId?: string | null;
      icon?: string;
      contentMarkdown?: string;
      template?: BoardTemplateId;
      boardConfig?: BoardConfig;
    }
  ) =>
    request<{ page: PageDTO }>(`/api/workspaces/${workspaceId}/pages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePage: (
    workspaceId: string,
    idOrSlug: string,
    payload: Partial<{
      title: string;
      slug: string;
      parentId: string | null;
      icon: string;
      sortOrder: number;
      contentMarkdown: string;
      boardConfig: BoardConfig;
    }>
  ) =>
    request<{ page: PageDTO }>(`/api/workspaces/${workspaceId}/pages/${idOrSlug}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deletePage: (workspaceId: string, idOrSlug: string) =>
    request<{ deleted: boolean }>(`/api/workspaces/${workspaceId}/pages/${idOrSlug}`, {
      method: 'DELETE',
    }),
  reorderPages: (workspaceId: string, orderedIds: string[], parentId: string | null) =>
    request<{ reordered: boolean }>(`/api/workspaces/${workspaceId}/pages/reorder`, {
      method: 'POST',
      body: JSON.stringify({ orderedIds, parentId }),
    }),

  // Boards: Sessions, Items, Metrics
  listSessions: (workspaceId: string, boardId: string) =>
    request<{ sessions: BoardSessionDTO[] }>(
      `/api/workspaces/${workspaceId}/boards/${boardId}/sessions`
    ),
  createSession: (
    workspaceId: string,
    boardId: string,
    payload: { title?: string; date?: string; area?: string; externalRunId?: string; notes?: string }
  ) =>
    request<{ session: BoardSessionDTO }>(
      `/api/workspaces/${workspaceId}/boards/${boardId}/sessions`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  deleteSession: (workspaceId: string, boardId: string, sessionId: string) =>
    request<{ deleted: boolean }>(
      `/api/workspaces/${workspaceId}/boards/${boardId}/sessions/${sessionId}`,
      { method: 'DELETE' }
    ),
  listItems: (
    workspaceId: string,
    boardId: string,
    params?: Record<string, string | undefined>
  ) => {
    const qs = new URLSearchParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') qs.set(k, v);
      }
    }
    const queryStr = qs.toString();
    return request<{ items: BoardItemDTO[]; total: number }>(
      `/api/workspaces/${workspaceId}/boards/${boardId}/items${queryStr ? `?${queryStr}` : ''}`
    );
  },
  createItem: (
    workspaceId: string,
    boardId: string,
    payload: {
      title: string;
      status?: string;
      sessionId?: string | null;
      fields?: Record<string, unknown>;
      bodyMarkdown?: string;
      rejectionReason?: string | null;
    }
  ) =>
    request<{ item: BoardItemDTO }>(`/api/workspaces/${workspaceId}/boards/${boardId}/items`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getItem: (workspaceId: string, itemId: string) =>
    request<{ item: BoardItemDTO }>(`/api/workspaces/${workspaceId}/items/${itemId}`),
  updateItem: (
    workspaceId: string,
    itemId: string,
    payload: Partial<{
      title: string;
      status: string;
      statusId: string;
      sessionId: string | null;
      fields: Record<string, unknown>;
      bodyMarkdown: string;
      rejectionReason: string | null;
    }>
  ) =>
    request<{ item: BoardItemDTO }>(`/api/workspaces/${workspaceId}/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteItem: (workspaceId: string, itemId: string) =>
    request<{ deleted: boolean }>(`/api/workspaces/${workspaceId}/items/${itemId}`, {
      method: 'DELETE',
    }),
  getMetrics: (workspaceId: string, boardId: string) =>
    request<BoardMetricsDTO>(`/api/workspaces/${workspaceId}/boards/${boardId}/metrics`),
};
