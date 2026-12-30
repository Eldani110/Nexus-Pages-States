import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import type { BoardConfig, FieldDef, FieldType, StatusCategory, StatusDef } from '@shared/types';

interface BoardConfigModalProps {
  open: boolean;
  config: BoardConfig;
  onClose: () => void;
  onSave: (nextConfig: BoardConfig) => Promise<void>;
}

const CATEGORIES: Array<{ id: StatusCategory; label: string }> = [
  { id: 'inbox', label: 'Inbox / Por filtrar' },
  { id: 'review', label: 'Revisión' },
  { id: 'approved', label: 'Aprobada' },
  { id: 'in_progress', label: 'En progreso' },
  { id: 'done', label: 'Completada / Publicada' },
  { id: 'rejected', label: 'Descartada' },
];

const FIELD_TYPES: Array<{ id: FieldType; label: string }> = [
  { id: 'text', label: 'Texto corto' },
  { id: 'textarea', label: 'Texto largo' },
  { id: 'select', label: 'Selección única' },
  { id: 'multi_select', label: 'Selección múltiple' },
  { id: 'number', label: 'Número' },
  { id: 'date', label: 'Fecha' },
  { id: 'url', label: 'URL' },
  { id: 'checkbox', label: 'Casilla (Sí/No)' },
];

function toId(label: string, fallback: string): string {
  const s = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return s || fallback;
}

export function BoardConfigModal({ open, config, onClose, onSave }: BoardConfigModalProps) {
  const [statuses, setStatuses] = useState<StatusDef[]>(() =>
    JSON.parse(JSON.stringify(config.statuses))
  );
  const [fields, setFields] = useState<FieldDef[]>(() =>
    JSON.parse(JSON.stringify(config.fields))
  );
  const [useSessions, setUseSessions] = useState<boolean>(config.useSessions);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  function addStatus() {
    const idx = statuses.length;
    setStatuses([
      ...statuses,
      {
        id: `estado_${Date.now().toString(36)}`,
        label: 'Nuevo estado',
        color: '#5865f2',
        order: idx,
        category: 'in_progress',
      },
    ]);
  }

  function moveStatus(idx: number, dir: -1 | 1) {
    const next = [...statuses];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setStatuses(next.map((s, i) => ({ ...s, order: i })));
  }

  function addField() {
    setFields([
      ...fields,
      {
        id: `campo_${Date.now().toString(36)}`,
        name: 'Nuevo campo',
        type: 'text',
        options: [],
        required: false,
      },
    ]);
  }

  async function handleSave() {
    setSaving(true);
    try {
      const normalizedStatuses = statuses.map((s, i) => ({
        ...s,
        id: s.id.trim() || toId(s.label, `st_${i}`),
        label: s.label.trim() || 'Estado',
        order: i,
      }));
      const normalizedFields = fields.map((f, i) => ({
        ...f,
        id: f.id.trim() || toId(f.name, `field_${i}`),
        name: f.name.trim() || 'Campo',
        options:
          f.type === 'select' || f.type === 'multi_select'
            ? (f.options ?? []).map((o) => o.trim()).filter(Boolean)
            : undefined,
      }));
      await onSave({
        ...config,
        statuses: normalizedStatuses,
        fields: normalizedFields,
        useSessions,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[90vh] bg-[#181a20] border border-white/[0.1] rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Configurar tablero</h2>
            <p className="text-xs text-zinc-400">
              Personaliza estados, categorías semánticas, campos personalizados y sesiones por fecha.
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.05]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Sessions toggle */}
          <div className="flex items-center justify-between p-4 rounded-xl bg-[#111318] border border-white/[0.08]">
            <div>
              <div className="text-xs font-semibold text-white">
                Usar Sesiones / Lotes por fecha
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Agrupa ítems por corrida o lluvia de ideas (ej. &quot;2026-12-29 · Lluvia #1&quot;) para
                revisarlos en Modo Triaje.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={useSessions}
                onChange={(e) => setUseSessions(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-10 h-5 bg-zinc-700 rounded-full peer peer-checked:bg-[#5865f2] after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
            </label>
          </div>

          {/* Statuses */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Estados ({statuses.length})
              </h3>
              <button
                type="button"
                onClick={addStatus}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#5865f2]/15 text-[#818cf8] border border-[#5865f2]/30 rounded-md hover:bg-[#5865f2]/25"
              >
                <Plus className="w-3.5 h-3.5" /> Añadir estado
              </button>
            </div>

            <div className="space-y-2">
              {statuses.map((st, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center bg-[#111318] border border-white/[0.08] rounded-lg p-2.5"
                >
                  <div className="col-span-1 flex items-center justify-center">
                    <input
                      type="color"
                      value={st.color}
                      onChange={(e) => {
                        const next = [...statuses];
                        next[idx] = { ...next[idx], color: e.target.value };
                        setStatuses(next);
                      }}
                      className="w-6 h-6 bg-transparent border-0 cursor-pointer rounded"
                    />
                  </div>
                  <div className="col-span-4">
                    <input
                      type="text"
                      value={st.label}
                      onChange={(e) => {
                        const next = [...statuses];
                        next[idx] = { ...next[idx], label: e.target.value };
                        setStatuses(next);
                      }}
                      placeholder="Etiqueta"
                      className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                    />
                  </div>
                  <div className="col-span-2">
                    <input
                      type="text"
                      value={st.id}
                      onChange={(e) => {
                        const next = [...statuses];
                        next[idx] = { ...next[idx], id: e.target.value };
                        setStatuses(next);
                      }}
                      placeholder="id"
                      className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2 py-1.5 text-[11px] font-mono text-zinc-300 focus:outline-none focus:border-[#5865f2]"
                    />
                  </div>
                  <div className="col-span-3">
                    <select
                      value={st.category}
                      onChange={(e) => {
                        const next = [...statuses];
                        next[idx] = { ...next[idx], category: e.target.value as StatusCategory };
                        setStatuses(next);
                      }}
                      className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#5865f2]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-2 flex items-center justify-end gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveStatus(idx, -1)}
                      className="p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === statuses.length - 1}
                      onClick={() => moveStatus(idx, 1)}
                      className="p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={statuses.length <= 1}
                      onClick={() => setStatuses(statuses.filter((_, i) => i !== idx))}
                      className="p-1 text-zinc-500 hover:text-red-400 disabled:opacity-30"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Custom Fields */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Campos personalizados ({fields.length})
              </h3>
              <button
                type="button"
                onClick={addField}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#5865f2]/15 text-[#818cf8] border border-[#5865f2]/30 rounded-md hover:bg-[#5865f2]/25"
              >
                <Plus className="w-3.5 h-3.5" /> Añadir campo
              </button>
            </div>

            <div className="space-y-2">
              {fields.map((f, idx) => (
                <div
                  key={idx}
                  className="bg-[#111318] border border-white/[0.08] rounded-lg p-3 space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-4">
                      <input
                        type="text"
                        value={f.name}
                        onChange={(e) => {
                          const next = [...fields];
                          next[idx] = { ...next[idx], name: e.target.value };
                          setFields(next);
                        }}
                        placeholder="Nombre visible"
                        className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                      />
                    </div>
                    <div className="col-span-3">
                      <input
                        type="text"
                        value={f.id}
                        onChange={(e) => {
                          const next = [...fields];
                          next[idx] = { ...next[idx], id: e.target.value };
                          setFields(next);
                        }}
                        placeholder="clave_api"
                        className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2 py-1.5 text-[11px] font-mono text-zinc-300 focus:outline-none focus:border-[#5865f2]"
                      />
                    </div>
                    <div className="col-span-3">
                      <select
                        value={f.type}
                        onChange={(e) => {
                          const next = [...fields];
                          next[idx] = { ...next[idx], type: e.target.value as FieldType };
                          setFields(next);
                        }}
                        className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#5865f2]"
                      >
                        {FIELD_TYPES.map((ft) => (
                          <option key={ft.id} value={ft.id}>
                            {ft.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-2">
                      <label className="flex items-center gap-1 text-[11px] text-zinc-400">
                        <input
                          type="checkbox"
                          checked={!!f.required}
                          onChange={(e) => {
                            const next = [...fields];
                            next[idx] = { ...next[idx], required: e.target.checked };
                            setFields(next);
                          }}
                          className="accent-[#5865f2]"
                        />
                        Req
                      </label>
                      <button
                        type="button"
                        onClick={() => setFields(fields.filter((_, i) => i !== idx))}
                        className="p-1 text-zinc-500 hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {(f.type === 'select' || f.type === 'multi_select') && (
                    <div>
                      <input
                        type="text"
                        value={(f.options ?? []).join(', ')}
                        onChange={(e) => {
                          const next = [...fields];
                          next[idx] = {
                            ...next[idx],
                            options: e.target.value.split(',').map((s) => s.trim()),
                          };
                          setFields(next);
                        }}
                        placeholder="Opciones separadas por coma (ej. Alta, Media, Baja)"
                        className="w-full bg-[#181a20] border border-white/[0.08] rounded-md px-2.5 py-1.5 text-xs text-zinc-300 placeholder-zinc-500 focus:outline-none focus:border-[#5865f2]"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.08] flex justify-end gap-2 bg-[#13151b]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs text-zinc-300 hover:text-white rounded-lg hover:bg-white/[0.05]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-4 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] disabled:opacity-50 text-white rounded-lg transition"
          >
            {saving ? 'Guardando...' : 'Guardar configuración'}
          </button>
        </div>
      </div>
    </div>
  );
}
