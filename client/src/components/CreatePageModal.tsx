import { useState } from 'react';
import { FileText, Folder, Kanban, X } from 'lucide-react';
import { BOARD_TEMPLATES } from '@shared/templates';
import type { BoardTemplateId, PageType } from '@shared/types';
import { PageIcon } from './PageIcon';

interface CreatePageModalProps {
  open: boolean;
  defaultType?: PageType;
  parentTitle?: string | null;
  onClose: () => void;
  onSubmit: (payload: {
    title: string;
    type: PageType;
    template?: BoardTemplateId;
    icon?: string;
  }) => Promise<void>;
}

const TEMPLATE_LIST: BoardTemplateId[] = ['idea_bank', 'video_catalog', 'pipeline_crm', 'blank'];

export function CreatePageModal({
  open,
  defaultType = 'board',
  parentTitle,
  onClose,
  onSubmit,
}: CreatePageModalProps) {
  const [type, setType] = useState<PageType>(defaultType);
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState<BoardTemplateId>('idea_bank');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const icon =
        type === 'board'
          ? BOARD_TEMPLATES[template].icon
          : type === 'hub'
            ? 'folder'
            : 'file-text';
      await onSubmit({
        title: title.trim(),
        type,
        template: type === 'board' ? template : undefined,
        icon,
      });
      setTitle('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#181a20] border border-white/[0.08] rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-white">Nueva página</h2>
            {parentTitle && (
              <p className="text-xs text-zinc-400 mt-0.5">Dentro de: {parentTitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-white p-1 rounded-md hover:bg-white/[0.05]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-2">Tipo de página</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'hub' as PageType, label: 'Hub / Carpeta', icon: Folder, desc: 'Agrupa áreas' },
                { id: 'doc' as PageType, label: 'Documento .md', icon: FileText, desc: 'Markdown GFM' },
                { id: 'board' as PageType, label: 'Tablero', icon: Kanban, desc: 'Estados y lotes' },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = type === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setType(opt.id)}
                    className={`text-left p-3 rounded-lg border transition ${
                      active
                        ? 'bg-[#5865f2]/15 border-[#5865f2]/50 text-white'
                        : 'bg-[#111318] border-white/[0.08] text-zinc-300 hover:border-white/20'
                    }`}
                  >
                    <Icon className={`w-4 h-4 mb-1.5 ${active ? 'text-[#818cf8]' : 'text-zinc-400'}`} />
                    <div className="text-xs font-medium">{opt.label}</div>
                    <div className="text-[11px] text-zinc-500">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">Título</label>
            <input
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                type === 'hub'
                  ? 'Ej. Impulse Entrepreneur'
                  : type === 'doc'
                    ? 'Ej. Guía Editorial y Tono'
                    : 'Ej. Banco de Ideas'
              }
              className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#5865f2]"
            />
          </div>

          {type === 'board' && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-2">
                Plantilla en 1 clic
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {TEMPLATE_LIST.map((tplId) => {
                  const tpl = BOARD_TEMPLATES[tplId];
                  const active = template === tplId;
                  return (
                    <button
                      key={tplId}
                      type="button"
                      onClick={() => {
                        setTemplate(tplId);
                        if (!title.trim() && tplId !== 'blank') {
                          setTitle(tpl.name);
                        }
                      }}
                      className={`text-left p-3 rounded-lg border transition ${
                        active
                          ? 'bg-[#5865f2]/15 border-[#5865f2]/50'
                          : 'bg-[#111318] border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <PageIcon
                          icon={tpl.icon}
                          type="board"
                          className={`w-3.5 h-3.5 ${active ? 'text-[#818cf8]' : 'text-zinc-400'}`}
                        />
                        <span className="text-xs font-medium text-white">{tpl.name}</span>
                      </div>
                      <p className="text-[11px] text-zinc-400 leading-snug">{tpl.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="text-xs text-red-300 bg-red-500/10 border border-red-500/25 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white rounded-lg hover:bg-white/[0.05]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="px-4 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white rounded-lg transition"
            >
              {submitting ? 'Creando...' : 'Crear página'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
