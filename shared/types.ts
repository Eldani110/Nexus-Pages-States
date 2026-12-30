export type StatusCategory =
  | 'inbox'
  | 'review'
  | 'approved'
  | 'in_progress'
  | 'done'
  | 'rejected';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'multi_select'
  | 'number'
  | 'date'
  | 'url'
  | 'checkbox';

export type PageType = 'hub' | 'doc' | 'board';

export type BoardTemplateId =
  | 'idea_bank'
  | 'video_catalog'
  | 'pipeline_crm'
  | 'blank';

export interface StatusDef {
  id: string;
  label: string;
  color: string;
  order: number;
  category: StatusCategory;
}

export interface FieldDef {
  id: string;
  name: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
}

export interface BoardConfig {
  statuses: StatusDef[];
  fields: FieldDef[];
  useSessions: boolean;
  template?: BoardTemplateId;
}

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  createdAt: string;
}

export interface WorkspaceDTO {
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: string;
  updatedAt: string;
}

export interface ApiKeyDTO {
  id: string;
  workspaceId: string;
  name: string;
  keyPrefix: string;
  scopedPageIds: string[] | null;
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

export interface PageDTO {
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

export interface PageTreeNode {
  id: string;
  slug: string;
  parentId: string | null;
  type: PageType;
  title: string;
  icon: string;
  sortOrder: number;
  boardConfig?: BoardConfig | null;
  stats?: {
    totalItems: number;
    byStatus: Record<string, number>;
    byCategory: Record<StatusCategory, number>;
  };
  children: PageTreeNode[];
}

export interface BoardSessionDTO {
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
  counts?: {
    total: number;
    inbox: number;
    review: number;
    approved: number;
    in_progress: number;
    done: number;
    rejected: number;
  };
}

export interface BoardItemDTO {
  id: string;
  workspaceId: string;
  boardId: string;
  sessionId: string | null;
  sessionTitle?: string | null;
  title: string;
  statusId: string;
  statusLabel?: string;
  statusCategory?: StatusCategory;
  fields: Record<string, unknown>;
  bodyMarkdown?: string;
  rejectionReason: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BoardMetricsDTO {
  boardId: string;
  boardSlug: string;
  boardTitle: string;
  total: number;
  byStatus: Record<string, number>;
  byCategory: {
    inbox: number;
    review: number;
    approved: number;
    in_progress: number;
    done: number;
    rejected: number;
  };
  approvedPct: number;
  donePct: number;
  last7DaysCreated: number;
  sessionsCount: number;
}

export interface DuplicateMatch {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  statusCategory: StatusCategory;
  rejectionReason: string | null;
  sessionId: string | null;
  fields: Record<string, unknown>;
}

export interface DuplicateCheckResult {
  candidate: string;
  isDuplicate: boolean;
  isSimilar: boolean;
  score: number;
  match: DuplicateMatch | null;
}
