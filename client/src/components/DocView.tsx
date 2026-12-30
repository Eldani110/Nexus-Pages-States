import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Columns2, Eye, Pencil, Plus, Save } from 'lucide-react';
import type { PageDTO, PageTreeNode } from '@shared/types';
import { PageIcon } from './PageIcon';

interface DocViewProps {
  page: PageDTO;
  childrenNodes: PageTreeNode[];
  onSave: (patch: { title?: string; contentMarkdown?: string }) => Promise<void>;
  onSelectPage: (pageId: string) => void;
  onCreateChild: () => void;
}

export function DocView({
  page,
  childrenNodes,
  onSave,
  onSelectPage,
  onCreateChild,
}: DocViewProps) {
  const [mode, setMode] = useState<'read' | 'edit' | 'split'>('read');
  const [title, setTitle] = useState(page.title);
  const [markdown, setMarkdown] = useState(page.contentMarkdown);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setTitle(page.title);
    setMarkdown(page.contentMarkdown);
    setSavedNotice(false);
  }, [page.id, page.title, page.contentMarkdown]);

  const dirty = title !== page.title || markdown !== page.contentMarkdown;

  async function handleSave() {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      await onSave({ title: title.trim() || page.title, contentMarkdown: markdown });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  return (
    <div className="h-full flex flex-col">
      {/* Top toolbar */}
      <div className="px-4 sm:px-6 py-3 border-b border-white/[0.08] bg-[#13151b]/60 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <PageIcon icon={page.icon} type="doc" className="w-4 h-4 text-[#818cf8] shrink-0" />
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => {
              if (title.trim() && title !== page.title) handleSave();
            }}
            className="bg-transparent text-sm sm:text-base font-semibold text-white focus:outline-none truncate flex-1"
          />
          <span className="hidden md:inline text-[11px] font-mono text-zinc-500">/{page.slug}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg bg-[#111318] p-0.5 border border-white/[0.08]">
            {[
              { id: 'read' as const, label: 'Lectura (.md)', icon: Eye },
              { id: 'edit' as const, label: 'Editar', icon: Pencil },
              { id: 'split' as const, label: 'Dividida', icon: Columns2 },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition ${
                    active ? 'bg-[#181a20] text-white font-medium' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={!dirty || saving}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition ${
              dirty
                ? 'bg-[#5865f2] hover:bg-[#4752c4] text-white'
                : 'bg-[#181a20] text-zinc-500 border border-white/[0.06]'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Guardando...' : savedNotice ? 'Guardado' : 'Guardar'}
          </button>
        </div>
      </div>

      {/* Sub-pages strip */}
      {(childrenNodes.length > 0 || true) && (
        <div className="px-4 sm:px-6 py-2 border-b border-white/[0.06] flex items-center gap-2 overflow-x-auto bg-[#111318]/40">
          <span className="text-[11px] text-zinc-500 shrink-0">Sub-páginas:</span>
          {childrenNodes.map((child) => (
            <button
              key={child.id}
              type="button"
              onClick={() => onSelectPage(child.id)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#181a20] hover:bg-white/[0.06] border border-white/[0.08] text-xs text-zinc-300 shrink-0"
            >
              <PageIcon icon={child.icon} type={child.type} className="w-3 h-3 text-[#818cf8]" />
              {child.title}
            </button>
          ))}
          <button
            type="button"
            onClick={onCreateChild}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-zinc-400 hover:text-white hover:bg-white/[0.05] shrink-0"
          >
            <Plus className="w-3 h-3" /> Añadir
          </button>
        </div>
      )}

      {/* Body */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {(mode === 'edit' || mode === 'split') && (
          <div
            className={`flex-1 flex flex-col min-h-0 ${
              mode === 'split' ? 'border-b lg:border-b-0 lg:border-r border-white/[0.08]' : ''
            }`}
          >
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              placeholder="# Título del documento&#10;&#10;Escribe en Markdown GFM (tablas, listas, checklists, bloques de código, citas)..."
              className="flex-1 w-full bg-[#111318] p-5 sm:p-8 text-sm font-mono text-zinc-200 placeholder-zinc-600 focus:outline-none resize-none leading-relaxed"
            />
          </div>
        )}

        {(mode === 'read' || mode === 'split') && (
          <div className="flex-1 overflow-y-auto p-5 sm:p-8">
            <div className="max-w-3xl mx-auto markdown-body">
              {markdown.trim() ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
              ) : (
                <div className="text-center py-16 text-zinc-500">
                  <p className="text-sm mb-3">Documento vacío.</p>
                  <button
                    type="button"
                    onClick={() => setMode('edit')}
                    className="px-3.5 py-1.5 text-xs bg-[#181a20] border border-white/[0.08] text-zinc-200 rounded-lg hover:bg-white/[0.06]"
                  >
                    Empezar a escribir
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
