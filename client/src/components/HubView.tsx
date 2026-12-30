import { FileText, FolderPlus, Kanban } from 'lucide-react';
import type { PageDTO, PageTreeNode, PageType } from '@shared/types';
import { PageIcon } from './PageIcon';

interface HubViewProps {
  page: PageDTO;
  childrenNodes: PageTreeNode[];
  onSelectPage: (pageId: string) => void;
  onCreateChild: (type: PageType) => void;
}

export function HubView({ page, childrenNodes, onSelectPage, onCreateChild }: HubViewProps) {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-8 py-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#5865f2]/15 border border-[#5865f2]/30 flex items-center justify-center text-[#818cf8]">
            <PageIcon icon={page.icon} type="hub" className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white tracking-tight">{page.title}</h1>
            <p className="text-xs text-zinc-400">
              Hub / Carpeta · {childrenNodes.length} {childrenNodes.length === 1 ? 'elemento' : 'elementos'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateChild('doc')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181a20] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 rounded-lg transition"
          >
            <FileText className="w-3.5 h-3.5 text-zinc-400" /> + Documento
          </button>
          <button
            type="button"
            onClick={() => onCreateChild('board')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg transition"
          >
            <Kanban className="w-3.5 h-3.5" /> + Tablero
          </button>
          <button
            type="button"
            onClick={() => onCreateChild('hub')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#181a20] hover:bg-white/[0.06] border border-white/[0.08] text-zinc-200 rounded-lg transition"
          >
            <FolderPlus className="w-3.5 h-3.5 text-zinc-400" /> + Sub-carpeta
          </button>
        </div>
      </div>

      {childrenNodes.length === 0 ? (
        <div className="mt-12 text-center py-14 border border-dashed border-white/[0.1] rounded-xl bg-[#181a20]/50">
          <p className="text-sm text-zinc-300 font-medium mb-1">Esta carpeta está vacía</p>
          <p className="text-xs text-zinc-500 mb-5">
            Agrega un Tablero de estados, un Documento Markdown o una Sub-carpeta.
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onCreateChild('board')}
              className="px-3.5 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
            >
              + Crear Tablero
            </button>
            <button
              type="button"
              onClick={() => onCreateChild('doc')}
              className="px-3.5 py-2 text-xs font-medium bg-[#181a20] border border-white/[0.08] text-zinc-200 rounded-lg hover:bg-white/[0.05]"
            >
              + Crear Documento
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {childrenNodes.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => onSelectPage(child.id)}
              className="text-left group bg-[#181a20] hover:bg-[#1d2028] border border-white/[0.08] hover:border-white/[0.16] rounded-xl p-4 transition flex flex-col justify-between min-h-[128px]"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PageIcon
                      icon={child.icon}
                      type={child.type}
                      className="w-4 h-4 text-[#818cf8] shrink-0"
                    />
                    <span className="text-sm font-medium text-white truncate">{child.title}</span>
                  </div>
                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.05] text-zinc-400">
                    {child.type}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 truncate">/{child.slug}</div>
              </div>

              {child.type === 'board' && child.boardConfig && child.stats ? (
                <div className="mt-4 pt-3 border-t border-white/[0.06]">
                  <div className="flex flex-wrap gap-1.5">
                    {child.boardConfig.statuses.map((st) => {
                      const cnt = child.stats?.byStatus[st.id] ?? 0;
                      return (
                        <span
                          key={st.id}
                          className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-[#111318] border border-white/[0.06] text-zinc-300"
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: st.color }}
                          />
                          <span>{st.label}:</span>
                          <strong className="text-white">{cnt}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="mt-4 pt-3 border-t border-white/[0.06] text-[11px] text-zinc-500">
                  {child.children.length > 0
                    ? `${child.children.length} sub-páginas`
                    : child.type === 'doc'
                      ? 'Documento Markdown (.md)'
                      : 'Carpeta vacía'}
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
