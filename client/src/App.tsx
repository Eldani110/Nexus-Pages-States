import { useCallback, useEffect, useState } from 'react';
import { FileText, Folder, Kanban, Menu } from 'lucide-react';
import type {
  BoardConfig,
  BoardTemplateId,
  PageDTO,
  PageTreeNode,
  PageType,
  UserDTO,
  WorkspaceDTO,
} from '@shared/types';
import { api, getToken, setToken } from './lib/api';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { CreatePageModal } from './components/CreatePageModal';
import { HubView } from './components/HubView';
import { DocView } from './components/DocView';
import { BoardView } from './components/BoardView';
import { WorkspaceSettingsView } from './components/WorkspaceSettingsView';

export function App() {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDTO[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [tree, setTree] = useState<PageTreeNode[]>([]);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<PageDTO | null>(null);
  const [activePageChildren, setActivePageChildren] = useState<PageTreeNode[]>([]);
  const [activeView, setActiveView] = useState<'page' | 'settings'>('page');
  const [authChecking, setAuthChecking] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Create Page modal state
  const [createModal, setCreateModal] = useState<{
    open: boolean;
    parentId: string | null;
    parentTitle: string | null;
    defaultType: PageType;
  }>({ open: false, parentId: null, parentTitle: null, defaultType: 'board' });

  const bootstrapAuth = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setAuthChecking(false);
      return;
    }
    try {
      const res = await api.me();
      setUser(res.user);
      setWorkspaces(res.workspaces);
      if (res.workspaces.length > 0) {
        const savedWs = localStorage.getItem('nps_active_ws');
        const found = res.workspaces.find((w) => w.id === savedWs);
        setActiveWorkspaceId(found ? found.id : res.workspaces[0].id);
      }
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    bootstrapAuth();
  }, [bootstrapAuth]);

  const loadTree = useCallback(async (wsId: string) => {
    const res = await api.getTree(wsId);
    setTree(res.tree);
    return res.tree;
  }, []);

  const loadSelectedPage = useCallback(async (wsId: string, pageId: string) => {
    try {
      const res = await api.getPage(wsId, pageId);
      setActivePage(res.page);
      setActivePageChildren(res.children);
    } catch {
      setActivePage(null);
      setActivePageChildren([]);
    }
  }, []);

  useEffect(() => {
    if (!activeWorkspaceId) return;
    localStorage.setItem('nps_active_ws', activeWorkspaceId);
    setSelectedPageId(null);
    setActivePage(null);
    setActiveView('page');
    loadTree(activeWorkspaceId).then((nodes) => {
      if (nodes.length > 0) {
        setSelectedPageId(nodes[0].id);
      }
    });
  }, [activeWorkspaceId, loadTree]);

  useEffect(() => {
    if (activeWorkspaceId && selectedPageId) {
      loadSelectedPage(activeWorkspaceId, selectedPageId);
    } else {
      setActivePage(null);
      setActivePageChildren([]);
    }
  }, [activeWorkspaceId, selectedPageId, loadSelectedPage]);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#111318] flex items-center justify-center text-xs text-zinc-500">
        Cargando Nexus Pages &amp; States...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={bootstrapAuth} />;
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  if (!activeWorkspace) {
    return (
      <div className="min-h-screen bg-[#111318] flex items-center justify-center p-4">
        <div className="bg-[#181a20] border border-white/[0.08] rounded-xl p-6 text-center space-y-4 max-w-sm w-full">
          <h2 className="text-sm font-semibold text-white">No tienes espacios todavía</h2>
          <button
            type="button"
            onClick={async () => {
              const res = await api.createWorkspace({ name: 'Principal' });
              setWorkspaces([res.workspace]);
              setActiveWorkspaceId(res.workspace.id);
            }}
            className="px-4 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
          >
            Crear espacio Principal
          </button>
        </div>
      </div>
    );
  }

  async function handleCreatePageSubmit(payload: {
    title: string;
    type: PageType;
    template?: BoardTemplateId;
    icon?: string;
  }) {
    const res = await api.createPage(activeWorkspace.id, {
      ...payload,
      parentId: createModal.parentId,
    });
    await loadTree(activeWorkspace.id);
    setSelectedPageId(res.page.id);
    setActiveView('page');
  }

  async function handleDeletePage(pageId: string, title: string) {
    if (!confirm(`¿Eliminar "${title}" y todas sus sub-páginas/ítems?`)) return;
    await api.deletePage(activeWorkspace.id, pageId);
    const updatedTree = await loadTree(activeWorkspace.id);
    if (selectedPageId === pageId) {
      setSelectedPageId(updatedTree[0]?.id ?? null);
    } else if (selectedPageId) {
      await loadSelectedPage(activeWorkspace.id, selectedPageId);
    }
  }

  async function handleMovePage(pageId: string, newParentId: string | null) {
    await api.updatePage(activeWorkspace.id, pageId, { parentId: newParentId });
    await loadTree(activeWorkspace.id);
    if (selectedPageId) {
      await loadSelectedPage(activeWorkspace.id, selectedPageId);
    }
  }

  async function handleReorderSiblings(parentId: string | null, orderedIds: string[]) {
    await api.reorderPages(activeWorkspace.id, orderedIds, parentId);
    await loadTree(activeWorkspace.id);
  }

  async function handleSaveDoc(patch: { title?: string; contentMarkdown?: string }) {
    if (!activePage) return;
    const res = await api.updatePage(activeWorkspace.id, activePage.id, patch);
    setActivePage(res.page);
    await loadTree(activeWorkspace.id);
  }

  async function handleSaveBoardConfig(nextConfig: BoardConfig) {
    if (!activePage) return;
    const res = await api.updatePage(activeWorkspace.id, activePage.id, {
      boardConfig: nextConfig,
    });
    setActivePage(res.page);
    await loadTree(activeWorkspace.id);
  }

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#111318] flex">
      <Sidebar
        user={user}
        workspaces={workspaces}
        activeWorkspace={activeWorkspace}
        tree={tree}
        selectedPageId={selectedPageId}
        activeView={activeView}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectWorkspace={(wsId) => setActiveWorkspaceId(wsId)}
        onCreateWorkspace={async (name) => {
          const res = await api.createWorkspace({ name });
          setWorkspaces((prev) => [...prev, res.workspace]);
          setActiveWorkspaceId(res.workspace.id);
        }}
        onSelectPage={(pageId) => {
          setSelectedPageId(pageId);
          setActiveView('page');
        }}
        onOpenSettings={() => setActiveView('settings')}
        onOpenCreatePage={(parentId, parentTitle, defaultType = 'board') =>
          setCreateModal({ open: true, parentId, parentTitle, defaultType })
        }
        onDeletePage={handleDeletePage}
        onMovePage={handleMovePage}
        onReorderSiblings={handleReorderSiblings}
        onLogout={() => {
          setToken(null);
          setUser(null);
        }}
      />

      <main className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        {/* Mobile topbar */}
        <div className="lg:hidden px-4 py-2.5 border-b border-white/[0.08] bg-[#13151b] flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.05]"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-xs font-semibold text-white truncate">{activeWorkspace.name}</span>
          <div className="w-8" />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {activeView === 'settings' ? (
            <WorkspaceSettingsView
              user={user}
              workspace={activeWorkspace}
              tree={tree}
              onWorkspaceUpdated={(updated) =>
                setWorkspaces((prev) => prev.map((w) => (w.id === updated.id ? updated : w)))
              }
              onWorkspaceDeleted={(deletedId) => {
                const remaining = workspaces.filter((w) => w.id !== deletedId);
                setWorkspaces(remaining);
                setActiveWorkspaceId(remaining[0]?.id ?? null);
              }}
            />
          ) : activePage ? (
            activePage.type === 'hub' ? (
              <HubView
                page={activePage}
                childrenNodes={activePageChildren}
                onSelectPage={(id) => setSelectedPageId(id)}
                onCreateChild={(type) =>
                  setCreateModal({
                    open: true,
                    parentId: activePage.id,
                    parentTitle: activePage.title,
                    defaultType: type,
                  })
                }
              />
            ) : activePage.type === 'doc' ? (
              <DocView
                page={activePage}
                childrenNodes={activePageChildren}
                onSave={handleSaveDoc}
                onSelectPage={(id) => setSelectedPageId(id)}
                onCreateChild={() =>
                  setCreateModal({
                    open: true,
                    parentId: activePage.id,
                    parentTitle: activePage.title,
                    defaultType: 'doc',
                  })
                }
              />
            ) : (
              <BoardView
                workspaceId={activeWorkspace.id}
                page={activePage}
                onUpdateBoardConfig={handleSaveBoardConfig}
                onTreeRefresh={() => {
                  loadTree(activeWorkspace.id);
                }}
              />
            )
          ) : (
            <div className="h-full flex items-center justify-center p-6">
              <div className="max-w-md text-center space-y-4">
                <h2 className="text-lg font-semibold text-white">
                  Bienvenido a {activeWorkspace.name}
                </h2>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Diseña tu estructura de páginas Markdown y Tableros de Estado configurables para
                  trabajar con humanos y agentes de IA.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCreateModal({
                        open: true,
                        parentId: null,
                        parentTitle: null,
                        defaultType: 'board',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
                  >
                    <Kanban className="w-3.5 h-3.5" /> + Nuevo Tablero
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCreateModal({
                        open: true,
                        parentId: null,
                        parentTitle: null,
                        defaultType: 'doc',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#181a20] border border-white/[0.08] text-zinc-200 hover:bg-white/[0.05] rounded-lg"
                  >
                    <FileText className="w-3.5 h-3.5" /> + Documento .md
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCreateModal({
                        open: true,
                        parentId: null,
                        parentTitle: null,
                        defaultType: 'hub',
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#181a20] border border-white/[0.08] text-zinc-200 hover:bg-white/[0.05] rounded-lg"
                  >
                    <Folder className="w-3.5 h-3.5" /> + Hub / Carpeta
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      <CreatePageModal
        open={createModal.open}
        defaultType={createModal.defaultType}
        parentTitle={createModal.parentTitle}
        onClose={() => setCreateModal((prev) => ({ ...prev, open: false }))}
        onSubmit={handleCreatePageSubmit}
      />
    </div>
  );
}
