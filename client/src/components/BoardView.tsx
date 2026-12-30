import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  Filter,
  Kanban,
  ListChecks,
  Plus,
  Search,
  Settings2,
  Table2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  BoardConfig,
  BoardItemDTO,
  BoardSessionDTO,
  PageDTO,
} from '@shared/types';
import { api } from '../lib/api';
import { PageIcon } from './PageIcon';
import { BoardConfigModal } from './BoardConfigModal';
import { ItemDetailModal } from './ItemDetailModal';

interface BoardViewProps {
  workspaceId: string;
  page: PageDTO;
  onUpdateBoardConfig: (nextConfig: BoardConfig) => Promise<void>;
  onTreeRefresh: () => void;
}

type BoardTab = 'table' | 'kanban' | 'triage' | 'sessions';

export function BoardView({
  workspaceId,
  page,
  onUpdateBoardConfig,
  onTreeRefresh,
}: BoardViewProps) {
  const config: BoardConfig = page.boardConfig ?? {
    statuses: [
      { id: 'pendiente', label: 'Pendiente', color: '#f59e0b', order: 0, category: 'inbox' },
      { id: 'completado', label: 'Completado', color: '#10b981', order: 1, category: 'done' },
    ],
    fields: [],
    useSessions: false,
  };

  const [activeTab, setActiveTab] = useState<BoardTab>('table');
  const [items, setItems] = useState<BoardItemDTO[]>([]);
  const [sessions, setSessions] = useState<BoardSessionDTO[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [selectFieldFilters, setSelectFieldFilters] = useState<Record<string, string>>({});

  // Modals
  const [configOpen, setConfigOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<BoardItemDTO | null>(null);
  const [newItemOpen, setNewItemOpen] = useState(false);
  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemStatus, setNewItemStatus] = useState(config.statuses[0]?.id ?? '');
  const [newItemSession, setNewItemSession] = useState('');
  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionDate, setNewSessionDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newSessionArea, setNewSessionArea] = useState('');
  const [newSessionNotes, setNewSessionNotes] = useState('');

  // Triage state
  const [triageSessionId, setTriageSessionId] = useState<string>('');
  const [triageLayout, setTriageLayout] = useState<'single' | 'list'>('single');
  const [rejectDrafts, setRejectDrafts] = useState<Record<string, string>>({});
  const [rejectPromptId, setRejectPromptId] = useState<string | null>(null);

  // Drag & drop state
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const loadBoardData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, sessionsRes] = await Promise.all([
        api.listItems(workspaceId, page.id, { includeBody: 'true', limit: '500' }),
        api.listSessions(workspaceId, page.id),
      ]);
      setItems(itemsRes.items);
      setSessions(sessionsRes.sessions);
    } finally {
      setLoading(false);
    }
  }, [workspaceId, page.id]);

  useEffect(() => {
    setStatusFilter('');
    setSessionFilter('');
    setSelectFieldFilters({});
    setSearchQ('');
    setNewItemStatus(config.statuses[0]?.id ?? '');
    loadBoardData();
  }, [page.id, loadBoardData]);

  const statusMap = useMemo(
    () => new Map(config.statuses.map((s) => [s.id, s])),
    [config.statuses]
  );

  const selectFields = useMemo(
    () => config.fields.filter((f) => f.type === 'select'),
    [config.fields]
  );

  const filteredItems = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter && item.statusId !== statusFilter) return false;
      if (sessionFilter) {
        if (sessionFilter === 'none' && item.sessionId !== null) return false;
        if (sessionFilter !== 'none' && item.sessionId !== sessionFilter) return false;
      }
      for (const [k, v] of Object.entries(selectFieldFilters)) {
        if (v && String(item.fields[k] ?? '') !== v) return false;
      }
      if (q) {
        const hay = `${item.title} ${Object.values(item.fields).join(' ')} ${item.rejectionReason ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, statusFilter, sessionFilter, selectFieldFilters, searchQ]);

  const triageItems = useMemo(() => {
    return items.filter((item) => {
      const cat = statusMap.get(item.statusId)?.category;
      if (cat !== 'inbox' && cat !== 'review') return false;
      if (triageSessionId && item.sessionId !== triageSessionId) return false;
      return true;
    });
  }, [items, statusMap, triageSessionId]);

  const approvedStatus =
    config.statuses.find((s) => s.category === 'approved') ??
    config.statuses.find((s) => s.category === 'in_progress') ??
    config.statuses[config.statuses.length - 1];

  const rejectedStatus =
    config.statuses.find((s) => s.category === 'rejected') ??
    config.statuses[config.statuses.length - 1];

  async function handleQuickStatusChange(itemId: string, nextStatusId: string, rejectionReason?: string | null) {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              statusId: nextStatusId,
              statusLabel: statusMap.get(nextStatusId)?.label ?? nextStatusId,
              statusCategory: statusMap.get(nextStatusId)?.category ?? it.statusCategory,
              rejectionReason: rejectionReason !== undefined ? rejectionReason : it.rejectionReason,
            }
          : it
      )
    );
    await api.updateItem(workspaceId, itemId, {
      statusId: nextStatusId,
      ...(rejectionReason !== undefined ? { rejectionReason } : {}),
    });
    const sessionsRes = await api.listSessions(workspaceId, page.id);
    setSessions(sessionsRes.sessions);
    onTreeRefresh();
  }

  async function handleCreateItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newItemTitle.trim()) return;
    await api.createItem(workspaceId, page.id, {
      title: newItemTitle.trim(),
      status: newItemStatus || config.statuses[0]?.id,
      sessionId: newItemSession || null,
    });
    setNewItemTitle('');
    setNewItemOpen(false);
    await loadBoardData();
    onTreeRefresh();
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    await api.createSession(workspaceId, page.id, {
      title: newSessionTitle.trim() || undefined,
      date: newSessionDate || undefined,
      area: newSessionArea.trim() || undefined,
      notes: newSessionNotes.trim() || undefined,
    });
    setNewSessionTitle('');
    setNewSessionArea('');
    setNewSessionNotes('');
    setNewSessionOpen(false);
    await loadBoardData();
  }

  async function handleSaveItemDetail(
    itemId: string,
    patch: {
      title: string;
      statusId: string;
      sessionId: string | null;
      fields: Record<string, unknown>;
      bodyMarkdown: string;
      rejectionReason: string | null;
    }
  ) {
    await api.updateItem(workspaceId, itemId, patch);
    await loadBoardData();
    onTreeRefresh();
  }

  async function handleDeleteItem(itemId: string) {
    await api.deleteItem(workspaceId, itemId);
    await loadBoardData();
    onTreeRefresh();
  }

  const visibleTableFields = config.fields.slice(0, 4);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 sm:px-6 py-3.5 border-b border-white/[0.08] bg-[#13151b]/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <PageIcon icon={page.icon} type="board" className="w-4 h-4 text-[#818cf8] shrink-0" />
          <h1 className="text-sm sm:text-base font-semibold text-white truncate">{page.title}</h1>
          <span className="hidden md:inline text-[11px] font-mono text-zinc-500 bg-white/[0.04] px-2 py-0.5 rounded">
            /{page.slug}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConfigOpen(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white bg-[#181a20] hover:bg-white/[0.06] border border-white/[0.08] rounded-lg transition"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Configurar tablero</span>
          </button>

          {config.useSessions && (
            <button
              type="button"
              onClick={() => setNewSessionOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-zinc-200 bg-[#181a20] hover:bg-white/[0.06] border border-white/[0.08] rounded-lg transition"
            >
              <Calendar className="w-3.5 h-3.5 text-[#818cf8]" />
              <span className="hidden sm:inline">+ Sesión</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setNewItemStatus(config.statuses[0]?.id ?? '');
              setNewItemSession(sessionFilter && sessionFilter !== 'none' ? sessionFilter : sessions[0]?.id ?? '');
              setNewItemOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg transition"
          >
            <Plus className="w-3.5 h-3.5" /> Nuevo ítem
          </button>
        </div>
      </div>

      {/* View Switcher + Filter Bar */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3 bg-[#111318]">
        <div className="flex items-center rounded-lg bg-[#181a20] p-0.5 border border-white/[0.08]">
          {[
            { id: 'table' as BoardTab, label: 'Tabla', icon: Table2 },
            { id: 'kanban' as BoardTab, label: 'Kanban', icon: Kanban },
            {
              id: 'triage' as BoardTab,
              label: `Triaje${triageItems.length > 0 ? ` (${triageItems.length})` : ''}`,
              icon: ListChecks,
            },
            ...(config.useSessions
              ? [{ id: 'sessions' as BoardTab, label: `Sesiones (${sessions.length})`, icon: Calendar }]
              : []),
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition ${
                  active ? 'bg-[#5865f2] text-white font-medium' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {(activeTab === 'table' || activeTab === 'kanban') && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Buscar..."
                className="bg-[#181a20] border border-white/[0.08] rounded-lg pl-8 pr-3 py-1 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-[#5865f2] w-40 sm:w-48"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-[#181a20] border border-white/[0.08] rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-[#5865f2]"
            >
              <option value="">Todos los estados</option>
              {config.statuses.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>

            {config.useSessions && sessions.length > 0 && (
              <select
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value)}
                className="bg-[#181a20] border border-white/[0.08] rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-[#5865f2] max-w-[200px]"
              >
                <option value="">Todas las sesiones</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
                <option value="none">Sin sesión</option>
              </select>
            )}

            {selectFields.map((sf) => (
              <select
                key={sf.id}
                value={selectFieldFilters[sf.id] ?? ''}
                onChange={(e) =>
                  setSelectFieldFilters((prev) => ({ ...prev, [sf.id]: e.target.value }))
                }
                className="bg-[#181a20] border border-white/[0.08] rounded-lg px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-[#5865f2]"
              >
                <option value="">{sf.name}: Todos</option>
                {(sf.options ?? []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ))}
          </div>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6">
        {loading ? (
          <div className="text-center py-16 text-xs text-zinc-500">Cargando tablero...</div>
        ) : activeTab === 'table' ? (
          /* 1. TABLE VIEW */
          <div className="bg-[#181a20] border border-white/[0.08] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.08] text-[11px] uppercase tracking-wider text-zinc-500 bg-[#13151b]/60">
                    <th className="py-2.5 px-4 font-semibold">Título</th>
                    <th className="py-2.5 px-3 font-semibold w-40">Estado</th>
                    {config.useSessions && <th className="py-2.5 px-3 font-semibold">Sesión</th>}
                    {visibleTableFields.map((f) => (
                      <th key={f.id} className="py-2.5 px-3 font-semibold">
                        {f.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-xs">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2 + (config.useSessions ? 1 : 0) + visibleTableFields.length}
                        className="py-12 text-center text-zinc-500"
                      >
                        No hay ítems que coincidan con los filtros.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const st = statusMap.get(item.statusId);
                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-white/[0.03] transition cursor-pointer"
                          onClick={() => setSelectedItem(item)}
                        >
                          <td className="py-2.5 px-4">
                            <div className="font-medium text-zinc-100">{item.title}</div>
                            {item.rejectionReason && (
                              <div className="text-[11px] text-red-400/80 mt-0.5 truncate max-w-md">
                                Descarte: {item.rejectionReason}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                            <div className="inline-flex items-center gap-1.5 bg-[#111318] border border-white/[0.08] rounded-md px-2 py-1">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: st?.color ?? '#5865f2' }}
                              />
                              <select
                                value={item.statusId}
                                onChange={(e) => handleQuickStatusChange(item.id, e.target.value)}
                                className="bg-transparent text-xs text-zinc-200 focus:outline-none cursor-pointer"
                              >
                                {config.statuses.map((opt) => (
                                  <option key={opt.id} value={opt.id} className="bg-[#181a20]">
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </td>
                          {config.useSessions && (
                            <td className="py-2.5 px-3 text-zinc-400 whitespace-nowrap">
                              {item.sessionTitle ? (
                                <span className="px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.06] text-[11px]">
                                  {item.sessionTitle}
                                </span>
                              ) : (
                                <span className="text-zinc-600">—</span>
                              )}
                            </td>
                          )}
                          {visibleTableFields.map((f) => {
                            const val = item.fields[f.id];
                            return (
                              <td key={f.id} className="py-2.5 px-3 text-zinc-300 max-w-[200px] truncate">
                                {f.type === 'checkbox'
                                  ? val
                                    ? 'Sí'
                                    : 'No'
                                  : Array.isArray(val)
                                    ? val.join(', ')
                                    : val !== undefined && val !== null && val !== ''
                                      ? String(val)
                                      : '—'}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === 'kanban' ? (
          /* 2. KANBAN VIEW */
          <div className="flex gap-4 h-full overflow-x-auto pb-2 items-start">
            {config.statuses.map((st) => {
              const colItems = filteredItems.filter((it) => it.statusId === st.id);
              return (
                <div
                  key={st.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={async () => {
                    if (draggingId) {
                      await handleQuickStatusChange(draggingId, st.id);
                      setDraggingId(null);
                    }
                  }}
                  className="w-72 shrink-0 bg-[#181a20] border border-white/[0.08] rounded-xl flex flex-col max-h-full"
                >
                  <div className="px-3.5 py-3 border-b border-white/[0.06] flex items-center justify-between">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: st.color }}
                      />
                      <span className="text-xs font-semibold text-white truncate">{st.label}</span>
                    </div>
                    <span className="text-[11px] text-zinc-500 font-mono">{colItems.length}</span>
                  </div>

                  <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                    {colItems.map((item) => (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={() => setDraggingId(item.id)}
                        onClick={() => setSelectedItem(item)}
                        className="p-3 rounded-lg bg-[#111318] hover:bg-[#151821] border border-white/[0.07] hover:border-white/[0.15] cursor-pointer transition space-y-2"
                      >
                        <div className="text-xs font-medium text-zinc-100 leading-snug">
                          {item.title}
                        </div>

                        {item.sessionTitle && (
                          <div className="text-[10px] text-zinc-400 truncate bg-white/[0.03] px-1.5 py-0.5 rounded inline-block max-w-full">
                            {item.sessionTitle}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-1">
                          {config.fields.slice(0, 2).map((f) => {
                            const val = item.fields[f.id];
                            if (!val) return null;
                            return (
                              <span
                                key={f.id}
                                className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400 truncate max-w-[140px]"
                              >
                                {String(val)}
                              </span>
                            );
                          })}
                        </div>

                        {item.rejectionReason && (
                          <div className="text-[10px] text-red-400/80 line-clamp-2">
                            {item.rejectionReason}
                          </div>
                        )}
                      </div>
                    ))}
                    {colItems.length === 0 && (
                      <div className="py-6 text-center text-[11px] text-zinc-600">Sin ítems</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : activeTab === 'triage' ? (
          /* 3. TRIAGE / HUMAN FILTERING VIEW */
          <div className="max-w-3xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#181a20] border border-white/[0.08] rounded-xl p-4">
              <div className="flex items-center gap-2.5">
                <Filter className="w-4 h-4 text-[#818cf8]" />
                <div>
                  <div className="text-xs font-semibold text-white">
                    Modo Triaje / Filtrado Humano
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {triageItems.length} pendientes por revisar
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {config.useSessions && (
                  <select
                    value={triageSessionId}
                    onChange={(e) => setTriageSessionId(e.target.value)}
                    className="bg-[#111318] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#5865f2]"
                  >
                    <option value="">Todas las sesiones</option>
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({(s.counts?.inbox ?? 0) + (s.counts?.review ?? 0)} pend.)
                      </option>
                    ))}
                  </select>
                )}

                <div className="flex rounded-lg bg-[#111318] p-0.5 border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setTriageLayout('single')}
                    className={`px-2.5 py-1 text-xs rounded-md ${
                      triageLayout === 'single' ? 'bg-[#181a20] text-white' : 'text-zinc-400'
                    }`}
                  >
                    Uno por uno
                  </button>
                  <button
                    type="button"
                    onClick={() => setTriageLayout('list')}
                    className={`px-2.5 py-1 text-xs rounded-md ${
                      triageLayout === 'list' ? 'bg-[#181a20] text-white' : 'text-zinc-400'
                    }`}
                  >
                    Lista enfocada
                  </button>
                </div>
              </div>
            </div>

            {triageItems.length === 0 ? (
              <div className="text-center py-16 bg-[#181a20] border border-white/[0.08] rounded-xl">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                <h3 className="text-sm font-semibold text-white">¡Todo filtrado!</h3>
                <p className="text-xs text-zinc-400 mt-1">
                  No quedan ítems pendientes en bandeja de entrada para esta selección.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {(triageLayout === 'single' ? triageItems.slice(0, 1) : triageItems).map(
                  (item, idx) => {
                    const showingReject = rejectPromptId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="bg-[#181a20] border border-white/[0.09] rounded-xl p-5 sm:p-6 space-y-4 shadow-lg"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            {triageLayout === 'single' && (
                              <div className="text-[11px] font-mono text-zinc-500">
                                Pendiente 1 de {triageItems.length}
                              </div>
                            )}
                            {triageLayout === 'list' && (
                              <div className="text-[11px] font-mono text-zinc-500">#{idx + 1}</div>
                            )}
                            <h3 className="text-base sm:text-lg font-semibold text-white leading-snug">
                              {item.title}
                            </h3>
                            {item.sessionTitle && (
                              <div className="text-xs text-zinc-400">{item.sessionTitle}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedItem(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white bg-[#111318] border border-white/[0.08] rounded-lg shrink-0"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Editar
                          </button>
                        </div>

                        {config.fields.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.06]">
                            {config.fields.map((f) => {
                              const val = item.fields[f.id];
                              if (val === undefined || val === null || val === '') return null;
                              return (
                                <div
                                  key={f.id}
                                  className="bg-[#111318] border border-white/[0.06] rounded-lg px-3 py-2"
                                >
                                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                                    {f.name}
                                  </div>
                                  <div className="text-xs text-zinc-200 mt-0.5 whitespace-pre-wrap">
                                    {Array.isArray(val) ? val.join(', ') : String(val)}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {item.bodyMarkdown && (
                          <div className="text-xs text-zinc-300 bg-[#111318] border border-white/[0.06] rounded-lg p-3 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono">
                            {item.bodyMarkdown}
                          </div>
                        )}

                        {showingReject && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-2">
                            <input
                              type="text"
                              autoFocus
                              value={rejectDrafts[item.id] ?? ''}
                              onChange={(e) =>
                                setRejectDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && rejectedStatus) {
                                  handleQuickStatusChange(
                                    item.id,
                                    rejectedStatus.id,
                                    rejectDrafts[item.id]?.trim() || null
                                  );
                                  setRejectPromptId(null);
                                }
                              }}
                              placeholder="Motivo de descarte (opcional, Enter para confirmar)..."
                              className="flex-1 bg-[#111318] border border-red-500/35 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-400"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (rejectedStatus) {
                                  handleQuickStatusChange(
                                    item.id,
                                    rejectedStatus.id,
                                    rejectDrafts[item.id]?.trim() || null
                                  );
                                  setRejectPromptId(null);
                                }
                              }}
                              className="px-4 py-2 text-xs font-medium bg-red-600 hover:bg-red-500 text-white rounded-lg"
                            >
                              Confirmar descarte
                            </button>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/[0.06]">
                          {approvedStatus && (
                            <button
                              type="button"
                              onClick={() => handleQuickStatusChange(item.id, approvedStatus.id)}
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg transition"
                            >
                              <Check className="w-4 h-4" /> Aprobar ({approvedStatus.label})
                            </button>
                          )}

                          {rejectedStatus && (
                            <button
                              type="button"
                              onClick={() =>
                                setRejectPromptId(showingReject ? null : item.id)
                              }
                              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 rounded-lg transition"
                            >
                              <XCircle className="w-4 h-4" /> Descartar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            )}
          </div>
        ) : (
          /* 4. SESSIONS / BATCHES VIEW */
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-white">Historial de Sesiones / Lotes</h2>
                <p className="text-xs text-zinc-400">
                  Haz clic en cualquier sesión para abrir directamente su Modo Triaje.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewSessionOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" /> Nueva sesión
              </button>
            </div>

            {sessions.length === 0 ? (
              <div className="text-center py-14 bg-[#181a20] border border-dashed border-white/[0.1] rounded-xl">
                <p className="text-xs text-zinc-400">
                  Aún no hay sesiones creadas. Crea una manualmente o envía un lote desde la API v1.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {sessions.map((s) => {
                  const pending = (s.counts?.inbox ?? 0) + (s.counts?.review ?? 0);
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        setTriageSessionId(s.id);
                        setActiveTab('triage');
                      }}
                      className="group bg-[#181a20] hover:bg-[#1c1f27] border border-white/[0.08] hover:border-white/[0.16] rounded-xl p-4 cursor-pointer transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-[#818cf8] shrink-0" />
                          <span className="text-sm font-medium text-white truncate">{s.title}</span>
                          {s.externalRunId && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400">
                              run:{s.externalRunId}
                            </span>
                          )}
                        </div>
                        {s.notes && (
                          <p className="text-xs text-zinc-400 mt-1 line-clamp-1">{s.notes}</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap shrink-0">
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300">
                          Por filtrar: {pending}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300">
                          Aprobadas: {(s.counts?.approved ?? 0) + (s.counts?.in_progress ?? 0) + (s.counts?.done ?? 0)}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-red-500/15 text-red-300">
                          Descartadas: {s.counts?.rejected ?? 0}
                        </span>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (confirm('¿Eliminar esta sesión? (Los ítems permanecerán sin sesión)')) {
                              await api.deleteSession(workspaceId, page.id, s.id);
                              await loadBoardData();
                            }
                          }}
                          className="p-1 text-zinc-500 hover:text-red-400 rounded"
                          title="Eliminar sesión"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modals */}
      <BoardConfigModal
        open={configOpen}
        config={config}
        onClose={() => setConfigOpen(false)}
        onSave={onUpdateBoardConfig}
      />

      <ItemDetailModal
        item={selectedItem}
        config={config}
        sessions={sessions}
        onClose={() => setSelectedItem(null)}
        onSave={handleSaveItemDetail}
        onDelete={handleDeleteItem}
      />

      {/* Quick Create Item Modal */}
      {newItemOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#181a20] border border-white/[0.1] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Nuevo ítem</h3>
              <button onClick={() => setNewItemOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateItem} className="space-y-3.5">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Título</label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={newItemTitle}
                  onChange={(e) => setNewItemTitle(e.target.value)}
                  placeholder="Ej. Cómo escalar un negocio con IA sin perder el toque humano"
                  className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Estado inicial</label>
                  <select
                    value={newItemStatus}
                    onChange={(e) => setNewItemStatus(e.target.value)}
                    className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                  >
                    {config.statuses.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
                {config.useSessions && (
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Sesión</label>
                    <select
                      value={newItemSession}
                      onChange={(e) => setNewItemSession(e.target.value)}
                      className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                    >
                      <option value="">Sin sesión</option>
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewItemOpen(false)}
                  className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
                >
                  Crear ítem
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Create Session Modal */}
      {newSessionOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#181a20] border border-white/[0.1] rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white">Nueva Sesión / Lote</h3>
              <button onClick={() => setNewSessionOpen(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSession} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Fecha</label>
                  <input
                    type="date"
                    value={newSessionDate}
                    onChange={(e) => setNewSessionDate(e.target.value)}
                    className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Área / Proceso</label>
                  <input
                    type="text"
                    value={newSessionArea}
                    onChange={(e) => setNewSessionArea(e.target.value)}
                    placeholder="Ej. Impulse Entrepreneur"
                    className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Título personalizado (opcional)
                </label>
                <input
                  type="text"
                  value={newSessionTitle}
                  onChange={(e) => setNewSessionTitle(e.target.value)}
                  placeholder="Si se deja vacío: YYYY-MM-DD · Lluvia #N"
                  className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Notas</label>
                <textarea
                  rows={2}
                  value={newSessionNotes}
                  onChange={(e) => setNewSessionNotes(e.target.value)}
                  className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewSessionOpen(false)}
                  className="px-3 py-1.5 text-xs text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
                >
                  Crear sesión
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
