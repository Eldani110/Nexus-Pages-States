import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Eye, Pencil, Save, Trash2, X } from 'lucide-react';
import type { BoardConfig, BoardItemDTO, BoardSessionDTO, FieldDef } from '@shared/types';

interface ItemDetailModalProps {
  item: BoardItemDTO | null;
  config: BoardConfig;
  sessions: BoardSessionDTO[];
  onClose: () => void;
  onSave: (
    itemId: string,
    patch: {
      title: string;
      statusId: string;
      sessionId: string | null;
      fields: Record<string, unknown>;
      bodyMarkdown: string;
      rejectionReason: string | null;
    }
  ) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
}

export function ItemDetailModal({
  item,
  config,
  sessions,
  onClose,
  onSave,
  onDelete,
}: ItemDetailModalProps) {
  const [title, setTitle] = useState('');
  const [statusId, setStatusId] = useState('');
  const [sessionId, setSessionId] = useState<string>('');
  const [fields, setFields] = useState<Record<string, unknown>>({});
  const [bodyMarkdown, setBodyMarkdown] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [mdTab, setMdTab] = useState<'edit' | 'preview'>('preview');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setStatusId(item.statusId);
    setSessionId(item.sessionId ?? '');
    setFields({ ...item.fields });
    setBodyMarkdown(item.bodyMarkdown ?? '');
    setRejectionReason(item.rejectionReason ?? '');
    setMdTab(item.bodyMarkdown?.trim() ? 'preview' : 'edit');
  }, [item]);

  if (!item) return null;

  const currentStatus = config.statuses.find((s) => s.id === statusId);

  async function handleSave() {
    if (!item || !title.trim()) return;
    setSaving(true);
    try {
      await onSave(item.id, {
        title: title.trim(),
        statusId,
        sessionId: sessionId || null,
        fields,
        bodyMarkdown,
        rejectionReason: rejectionReason.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  function renderFieldInput(field: FieldDef) {
    const val = fields[field.id];
    switch (field.type) {
      case 'textarea':
        return (
          <textarea
            rows={2}
            value={typeof val === 'string' ? val : ''}
            onChange={(e) => setFields({ ...fields, [field.id]: e.target.value })}
            className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
          />
        );
      case 'select':
        return (
          <select
            value={typeof val === 'string' ? val : ''}
            onChange={(e) => setFields({ ...fields, [field.id]: e.target.value })}
            className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
          >
            <option value="">— Seleccionar —</option>
            {(field.options ?? []).map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        );
      case 'multi_select': {
        const selected = Array.isArray(val) ? (val as string[]) : [];
        return (
          <div className="flex flex-wrap gap-1.5">
            {(field.options ?? []).map((opt) => {
              const active = selected.includes(opt);
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    const next = active
                      ? selected.filter((v) => v !== opt)
                      : [...selected, opt];
                    setFields({ ...fields, [field.id]: next });
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs border transition ${
                    active
                      ? 'bg-[#5865f2]/20 border-[#5865f2]/50 text-white'
                      : 'bg-[#111318] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        );
      }
      case 'number':
        return (
          <input
            type="number"
            value={val === undefined || val === null ? '' : String(val)}
            onChange={(e) =>
              setFields({
                ...fields,
                [field.id]: e.target.value === '' ? '' : Number(e.target.value),
              })
            }
            className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
          />
        );
      case 'date':
        return (
          <input
            type="date"
            value={typeof val === 'string' ? val : ''}
            onChange={(e) => setFields({ ...fields, [field.id]: e.target.value })}
            className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
          />
        );
      case 'url':
        return (
          <input
            type="url"
            value={typeof val === 'string' ? val : ''}
            onChange={(e) => setFields({ ...fields, [field.id]: e.target.value })}
            placeholder="https://..."
            className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
          />
        );
      case 'checkbox':
        return (
          <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(val)}
              onChange={(e) => setFields({ ...fields, [field.id]: e.target.checked })}
              className="accent-[#5865f2] w-4 h-4"
            />
            <span>Activado</span>
          </label>
        );
      default:
        return (
          <input
            type="text"
            value={typeof val === 'string' ? val : val !== undefined && val !== null ? String(val) : ''}
            onChange={(e) => setFields({ ...fields, [field.id]: e.target.value })}
            className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
          />
        );
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-2xl h-full bg-[#181a20] border-l border-white/[0.1] shadow-2xl flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: currentStatus?.color ?? '#5865f2' }}
            />
            <span className="text-xs text-zinc-400 font-mono truncate">ID: {item.id.slice(0, 8)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                if (confirm('¿Eliminar este ítem permanentemente?')) {
                  await onDelete(item.id);
                  onClose();
                }
              }}
              className="p-1.5 rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10"
              title="Eliminar ítem"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.05]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-transparent text-lg font-semibold text-white focus:outline-none border-b border-transparent focus:border-[#5865f2] pb-1"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-zinc-400 mb-1">Estado</label>
              <select
                value={statusId}
                onChange={(e) => setStatusId(e.target.value)}
                className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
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
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Sesión / Lote
                </label>
                <select
                  value={sessionId}
                  onChange={(e) => setSessionId(e.target.value)}
                  className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                >
                  <option value="">Sin sesión asignada</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {(currentStatus?.category === 'rejected' || rejectionReason) && (
            <div className="p-3 rounded-lg bg-red-500/5 border border-red-500/20">
              <label className="block text-[11px] font-medium text-red-300 mb-1">
                Motivo de descarte
              </label>
              <input
                type="text"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Ej. Tema repetido o fuera de audiencia..."
                className="w-full bg-[#111318] border border-red-500/25 rounded-md px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-400"
              />
            </div>
          )}

          {/* Custom fields */}
          {config.fields.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-white/[0.06]">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Campos del tablero
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {config.fields.map((field) => (
                  <div
                    key={field.id}
                    className={field.type === 'textarea' ? 'sm:col-span-2' : ''}
                  >
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      {field.name}
                    </label>
                    {renderFieldInput(field)}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Markdown body */}
          <div className="pt-3 border-t border-white/[0.06]">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                Apuntes y desarrollo (.md)
              </h3>
              <div className="flex rounded-md bg-[#111318] p-0.5 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setMdTab('preview')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded ${
                    mdTab === 'preview' ? 'bg-[#181a20] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Eye className="w-3 h-3" /> Lectura
                </button>
                <button
                  type="button"
                  onClick={() => setMdTab('edit')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded ${
                    mdTab === 'edit' ? 'bg-[#181a20] text-white' : 'text-zinc-400'
                  }`}
                >
                  <Pencil className="w-3 h-3" /> Editar
                </button>
              </div>
            </div>

            {mdTab === 'edit' ? (
              <textarea
                rows={10}
                value={bodyMarkdown}
                onChange={(e) => setBodyMarkdown(e.target.value)}
                placeholder="## Guion / Notas&#10;&#10;- Puntos clave&#10;- Enlaces de referencia..."
                className="w-full bg-[#111318] border border-white/[0.08] rounded-lg p-3.5 text-xs font-mono text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-[#5865f2] leading-relaxed"
              />
            ) : (
              <div className="min-h-[160px] bg-[#111318] border border-white/[0.08] rounded-lg p-4 markdown-body">
                {bodyMarkdown.trim() ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{bodyMarkdown}</ReactMarkdown>
                ) : (
                  <p className="text-xs text-zinc-500 italic">
                    Sin apuntes Markdown todavía. Cambia a &quot;Editar&quot; para añadir contenido.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-[#13151b] flex items-center justify-between">
          <span className="text-[11px] text-zinc-500">
            Actualizado: {new Date(item.updatedAt).toLocaleString()}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-zinc-300 hover:text-white rounded-lg hover:bg-white/[0.05]"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white rounded-lg transition"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
