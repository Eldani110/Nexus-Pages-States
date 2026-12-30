import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  FolderInput,
  Layers,
  LogOut,
  MoreHorizontal,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import type { PageTreeNode, PageType, UserDTO, WorkspaceDTO } from '@shared/types';
import { PageIcon } from './PageIcon';

interface SidebarProps {
  user: UserDTO;
  workspaces: WorkspaceDTO[];
  activeWorkspace: WorkspaceDTO;
  tree: PageTreeNode[];
  selectedPageId: string | null;
  activeView: 'page' | 'settings';
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectWorkspace: (wsId: string) => void;
  onCreateWorkspace: (name: string) => Promise<void>;
  onSelectPage: (pageId: string) => void;
  onOpenSettings: () => void;
  onOpenCreatePage: (parentId: string | null, parentTitle: string | null, defaultType?: PageType) => void;
  onDeletePage: (pageId: string, title: string) => Promise<void>;
  onMovePage: (pageId: string, newParentId: string | null) => Promise<void>;
  onReorderSiblings: (parentId: string | null, orderedIds: string[]) => Promise<void>;
  onLogout: () => void;
}

function flattenPages(nodes: PageTreeNode[], depth = 0): Array<{ id: string; title: string; depth: number }> {
  const res: Array<{ id: string; title: string; depth: number }> = [];
  for (const n of nodes) {
    res.push({ id: n.id, title: n.title, depth });
    res.push(...flattenPages(n.children, depth + 1));
  }
  return res;
}

export function Sidebar({
  user,
  workspaces,
  activeWorkspace,
  tree,
  selectedPageId,
  activeView,
  mobileOpen,
  onCloseMobile,
  onSelectWorkspace,
  onCreateWorkspace,
  onSelectPage,
  onOpenSettings,
  onOpenCreatePage,
  onDeletePage,
  onMovePage,
  onReorderSiblings,
  onLogout,
}: SidebarProps) {
  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [creatingWs, setCreatingWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [moveTargetId, setMoveTargetId] = useState<string | null>(null);

  const flatAll = flattenPages(tree);

  function toggleExpand(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: prev[id] === undefined ? false : !prev[id] }));
  }

  async function handleCreateWs(e: React.FormEvent) {
    e.preventDefault();
    if (!newWsName.trim()) return;
    await onCreateWorkspace(newWsName.trim());
    setNewWsName('');
    setCreatingWs(false);
    setWsMenuOpen(false);
  }

  function renderNodes(nodes: PageTreeNode[], parentId: string | null, depth: number) {
    return nodes.map((node, index) => {
      const isSelected = activeView === 'page' && selectedPageId === node.id;
      const isExpanded = expanded[node.id] ?? true;
      const hasChildren = node.children.length > 0;
      const inboxCount = node.stats?.byCategory.inbox ?? 0;

      return (
        <div key={node.id}>
          <div
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            className={`group relative flex items-center gap-1.5 pr-2 py-1.5 rounded-md text-[13px] cursor-pointer transition ${
              isSelected
                ? 'bg-[#5865f2]/15 text-white font-medium'
                : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
            }`}
            onClick={() => {
              onSelectPage(node.id);
              onCloseMobile();
            }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(node.id);
              }}
              className={`w-4 h-4 flex items-center justify-center rounded hover:bg-white/10 ${
                hasChildren ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {isExpanded ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>

            <PageIcon
              icon={node.icon}
              type={node.type}
              className={`w-3.5 h-3.5 shrink-0 ${
                isSelected ? 'text-[#818cf8]' : 'text-zinc-500 group-hover:text-zinc-300'
              }`}
            />

            <span className="truncate flex-1">{node.title}</span>

            {node.type === 'board' && inboxCount > 0 && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-medium">
                {inboxCount}
              </span>
            )}

            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition">
              <button
                type="button"
                title="Añadir sub-página"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenCreatePage(node.id, node.title);
                }}
                className="p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Opciones"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpenId(menuOpenId === node.id ? null : node.id);
                }}
                className="p-0.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>

            {menuOpenId === node.id && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-2 top-8 z-30 w-44 bg-[#181a20] border border-white/[0.1] rounded-lg shadow-xl py-1 text-xs"
              >
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => {
                    const ids = nodes.map((n) => n.id);
                    [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
                    onReorderSiblings(parentId, ids);
                    setMenuOpenId(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30 flex items-center gap-2"
                >
                  <ArrowUp className="w-3.5 h-3.5" /> Subir orden
                </button>
                <button
                  type="button"
                  disabled={index === nodes.length - 1}
                  onClick={() => {
                    const ids = nodes.map((n) => n.id);
                    [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]];
                    onReorderSiblings(parentId, ids);
                    setMenuOpenId(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-zinc-300 hover:bg-white/[0.06] disabled:opacity-30 flex items-center gap-2"
                >
                  <ArrowDown className="w-3.5 h-3.5" /> Bajar orden
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoveTargetId(node.id);
                    setMenuOpenId(null);
                  }}
                  className="w-full px-3 py-1.5 text-left text-zinc-300 hover:bg-white/[0.06] flex items-center gap-2"
                >
                  <FolderInput className="w-3.5 h-3.5" /> Mover a...
                </button>
                <div className="my-1 border-t border-white/[0.08]" />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpenId(null);
                    onDeletePage(node.id, node.title);
                  }}
                  className="w-full px-3 py-1.5 text-left text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar
                </button>
              </div>
            )}
          </div>

          {hasChildren && isExpanded && (
            <div>{renderNodes(node.children, node.id, depth + 1)}</div>
          )}
        </div>
      );
    });
  }

  const content = (
    <aside className="w-64 shrink-0 h-full bg-[#13151b] border-r border-white/[0.08] flex flex-col select-none">
      {/* Workspace switcher */}
      <div className="p-3 border-b border-white/[0.08] relative">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setWsMenuOpen(!wsMenuOpen)}
            className="flex-1 min-w-0 flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.05] transition text-left"
          >
            <div className="w-7 h-7 rounded-md bg-[#5865f2]/20 border border-[#5865f2]/30 flex items-center justify-center text-[#818cf8] shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">{activeWorkspace.name}</div>
              <div className="text-[10px] text-zinc-500 truncate">/{activeWorkspace.slug}</div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-zinc-400 hover:text-white rounded-md hover:bg-white/[0.05]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {wsMenuOpen && (
          <div className="absolute left-3 right-3 top-14 z-40 bg-[#181a20] border border-white/[0.1] rounded-xl shadow-2xl p-1.5">
            <div className="px-2 py-1 text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
              Espacios de trabajo
            </div>
            <div className="max-h-48 overflow-y-auto space-y-0.5">
              {workspaces.map((ws) => (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => {
                    onSelectWorkspace(ws.id);
                    setWsMenuOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between transition ${
                    ws.id === activeWorkspace.id
                      ? 'bg-[#5865f2]/15 text-white font-medium'
                      : 'text-zinc-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="truncate">{ws.name}</span>
                  <span className="text-[10px] text-zinc-500">{ws.slug}</span>
                </button>
              ))}
            </div>
            <div className="my-1.5 border-t border-white/[0.08]" />
            {creatingWs ? (
              <form onSubmit={handleCreateWs} className="p-1 space-y-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newWsName}
                  onChange={(e) => setNewWsName(e.target.value)}
                  placeholder="Nombre del espacio..."
                  className="w-full bg-[#111318] border border-white/[0.1] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                />
                <div className="flex justify-end gap-1">
                  <button
                    type="button"
                    onClick={() => setCreatingWs(false)}
                    className="px-2 py-1 text-[11px] text-zinc-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-[11px] bg-[#5865f2] text-white rounded-md"
                  >
                    Crear
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setCreatingWs(true)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-[#818cf8] hover:bg-[#5865f2]/10 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> Nuevo espacio
              </button>
            )}
          </div>
        )}
      </div>

      {/* Tree header */}
      <div className="px-3 pt-3 pb-1.5 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Páginas y Tableros
        </span>
        <button
          type="button"
          onClick={() => onOpenCreatePage(null, null)}
          title="Nueva página raíz"
          className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.06] transition"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Page tree */}
      <div
        className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5"
        onClick={() => setMenuOpenId(null)}
      >
        {tree.length === 0 ? (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-zinc-500 mb-3">Aún no hay páginas en este espacio.</p>
            <button
              type="button"
              onClick={() => onOpenCreatePage(null, null, 'board')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#5865f2]/15 text-[#818cf8] border border-[#5865f2]/30 rounded-lg hover:bg-[#5865f2]/25 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Crear primera página
            </button>
          </div>
        ) : (
          renderNodes(tree, null, 0)
        )}
      </div>

      {/* Footer: Settings + User */}
      <div className="p-2.5 border-t border-white/[0.08] space-y-1">
        <button
          type="button"
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs transition ${
            activeView === 'settings'
              ? 'bg-[#5865f2]/15 text-white font-medium'
              : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
          }`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span>Ajustes &amp; API Agentes</span>
        </button>

        <div className="flex items-center justify-between px-2.5 py-1.5">
          <div className="min-w-0">
            <div className="text-xs font-medium text-zinc-200 truncate">{user.name}</div>
            <div className="text-[10px] text-zinc-500 truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Cerrar sesión"
            className="p-1.5 rounded-md text-zinc-500 hover:text-red-400 hover:bg-white/[0.05] transition"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Move parent modal */}
      {moveTargetId && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#181a20] border border-white/[0.1] rounded-xl p-4 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-white">Mover página a...</h3>
              <button onClick={() => setMoveTargetId(null)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              <button
                type="button"
                onClick={async () => {
                  await onMovePage(moveTargetId, null);
                  setMoveTargetId(null);
                }}
                className="w-full text-left px-3 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/[0.06]"
              >
                / Raíz del espacio
              </button>
              {flatAll
                .filter((p) => p.id !== moveTargetId)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    style={{ paddingLeft: `${12 + p.depth * 14}px` }}
                    onClick={async () => {
                      await onMovePage(moveTargetId, p.id);
                      setMoveTargetId(null);
                    }}
                    className="w-full text-left pr-3 py-1.5 rounded-lg text-xs text-zinc-300 hover:bg-white/[0.06] truncate"
                  >
                    {p.title}
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full">{content}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="relative z-10 h-full">{content}</div>
          <div className="flex-1 bg-black/60 backdrop-blur-xs" onClick={onCloseMobile} />
        </div>
      )}
    </>
  );
}
