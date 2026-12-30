import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Plus,
  Settings,
  ShieldAlert,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';
import type { ApiKeyDTO, PageTreeNode, UserDTO, WorkspaceDTO } from '@shared/types';
import { api } from '../lib/api';

interface WorkspaceSettingsViewProps {
  user: UserDTO;
  workspace: WorkspaceDTO;
  tree: PageTreeNode[];
  onWorkspaceUpdated: (ws: WorkspaceDTO) => void;
  onWorkspaceDeleted: (wsId: string) => void;
}

function flattenTree(nodes: PageTreeNode[], depth = 0): Array<{ id: string; title: string; slug: string; type: string; depth: number }> {
  const out: Array<{ id: string; title: string; slug: string; type: string; depth: number }> = [];
  for (const n of nodes) {
    out.push({ id: n.id, title: n.title, slug: n.slug, type: n.type, depth });
    out.push(...flattenTree(n.children, depth + 1));
  }
  return out;
}

export function WorkspaceSettingsView({
  user,
  workspace,
  tree,
  onWorkspaceUpdated,
  onWorkspaceDeleted,
}: WorkspaceSettingsViewProps) {
  const [tab, setTab] = useState<'api' | 'general' | 'users'>('api');
  const [apiKeys, setApiKeys] = useState<ApiKeyDTO[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<string[]>([]);
  const [createdPlainKey, setCreatedPlainKey] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // General state
  const [wsName, setWsName] = useState(workspace.name);
  const [wsDesc, setWsDesc] = useState(workspace.description);
  const [savingWs, setSavingWs] = useState(false);

  // Users state (admin)
  const [users, setUsers] = useState<UserDTO[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserPass, setNewUserPass] = useState('');
  const [newUserRole, setNewUserRole] = useState<'member' | 'admin'>('member');
  const [userMsg, setUserMsg] = useState<string | null>(null);

  const baseUrl = window.location.origin;
  const flatPages = flattenTree(tree);
  const sampleBoardSlug = flatPages.find((p) => p.type === 'board')?.slug ?? 'banco-de-ideas';

  const loadKeys = useCallback(async () => {
    const res = await api.listApiKeys(workspace.id);
    setApiKeys(res.apiKeys);
  }, [workspace.id]);

  useEffect(() => {
    setWsName(workspace.name);
    setWsDesc(workspace.description);
    setCreatedPlainKey(null);
    loadKeys();
  }, [workspace.id, workspace.name, workspace.description, loadKeys]);

  useEffect(() => {
    if (tab === 'users' && user.role === 'admin') {
      api.listUsers().then((r) => setUsers(r.users)).catch(() => {});
    }
  }, [tab, user.role]);

  function copyText(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    const res = await api.createApiKey(workspace.id, {
      name: newKeyName.trim(),
      scopedPageIds: selectedScopes.length > 0 ? selectedScopes : null,
    });
    setCreatedPlainKey(res.plainKey);
    setNewKeyName('');
    setSelectedScopes([]);
    await loadKeys();
  }

  async function handleRevokeKey(keyId: string) {
    if (!confirm('¿Revocar esta API Key? Los agentes que la usen perderán acceso de inmediato.')) {
      return;
    }
    await api.revokeApiKey(workspace.id, keyId);
    await loadKeys();
  }

  async function handleSaveGeneral(e: React.FormEvent) {
    e.preventDefault();
    setSavingWs(true);
    try {
      const res = await api.updateWorkspace(workspace.id, { name: wsName, description: wsDesc });
      onWorkspaceUpdated(res.workspace);
    } finally {
      setSavingWs(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setUserMsg(null);
    try {
      await api.createUser({
        email: newUserEmail,
        name: newUserName || undefined,
        password: newUserPass,
        role: newUserRole,
      });
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPass('');
      setUserMsg('Usuario creado correctamente.');
      const r = await api.listUsers();
      setUsers(r.users);
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'Error creando usuario');
    }
  }

  const keyPlaceholder = createdPlainKey || 'sk_tu_api_key_aqui';

  const agentSummaryDoc = `# Nexus Pages & States — Guía rápida para Agentes IA (${workspace.name})
Base URL: ${baseUrl}
Auth Header: Authorization: Bearer ${keyPlaceholder}
OpenAPI 3.0 Spec: ${baseUrl}/api/v1/openapi.json

## Endpoints principales
- GET  /api/v1/tree -> Lista árbol de páginas y tableros con sus estados y campos.
- GET  /api/v1/pages/:idOrSlug -> Lee documento Markdown, Hub o Tablero.
- GET  /api/v1/boards/:idOrSlug/summary -> Resumen compacto anti-repetición (sin bodyMarkdown).
- POST /api/v1/boards/:idOrSlug/check-duplicates -> Verifica candidatos contra TODO el historial.
- POST /api/v1/boards/:idOrSlug/sessions -> Crea sesión/lote por fecha.
- POST /api/v1/boards/:idOrSlug/items/batch -> Inserta lote completo con sesión automática y dedupe: true.
- PATCH /api/v1/items/:id -> Cambia estado, campos, bodyMarkdown o rejectionReason.
- GET  /api/v1/boards/:idOrSlug/metrics -> KPIs planos para monitoreo automático.`;

  const curlExamples = `# 1. Ver árbol del espacio
curl -s "${baseUrl}/api/v1/tree" \\
  -H "Authorization: Bearer ${keyPlaceholder}"

# 2. Resumen compacto anti-repetición antes de proponer ideas
curl -s "${baseUrl}/api/v1/boards/${sampleBoardSlug}/summary?limit=500" \\
  -H "Authorization: Bearer ${keyPlaceholder}"

# 3. Verificar duplicados contra el historial
curl -s -X POST "${baseUrl}/api/v1/boards/${sampleBoardSlug}/check-duplicates" \\
  -H "Authorization: Bearer ${keyPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"candidates": ["Cómo automatizar ventas con IA"]}'

# 4. Insertar lote con sesión automática y deduplicación
curl -s -X POST "${baseUrl}/api/v1/boards/${sampleBoardSlug}/items/batch" \\
  -H "Authorization: Bearer ${keyPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{"autoCreateSession": true, "sessionArea": "Contenido", "dedupe": true, "items": [{"title": "Nueva idea de prueba", "fields": {"prioridad": "Alta"}}]}'

# 5. Métricas KPI del tablero
curl -s "${baseUrl}/api/v1/boards/${sampleBoardSlug}/metrics" \\
  -H "Authorization: Bearer ${keyPlaceholder}"`;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight">
            Ajustes del Espacio · {workspace.name}
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Gestiona credenciales de API para Nexus Agents, configuración general y usuarios.
          </p>
        </div>

        <div className="flex rounded-lg bg-[#181a20] p-1 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab('api')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition ${
              tab === 'api' ? 'bg-[#5865f2] text-white font-medium' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" /> API &amp; Agentes
          </button>
          <button
            type="button"
            onClick={() => setTab('general')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition ${
              tab === 'general' ? 'bg-[#5865f2] text-white font-medium' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Settings className="w-3.5 h-3.5" /> General
          </button>
          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => setTab('users')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition ${
                tab === 'users' ? 'bg-[#5865f2] text-white font-medium' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Usuarios
            </button>
          )}
        </div>
      </div>

      {tab === 'api' && (
        <div className="space-y-6">
          {/* Connection Info */}
          <div className="bg-[#181a20] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white">Conexión API / Agentes IA</h2>
                <p className="text-xs text-zinc-400">
                  Cada API Key aísla estrictamente el acceso a <strong>{workspace.name}</strong>.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copyText('summary-doc', agentSummaryDoc)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg transition"
                >
                  {copiedId === 'summary-doc' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  Copiar guía para Nexus Agents
                </button>
                <a
                  href="/api/v1/openapi.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#111318] hover:bg-white/[0.05] border border-white/[0.08] text-zinc-200 rounded-lg transition"
                >
                  OpenAPI 3.0 JSON
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-[#111318] border border-white/[0.08] rounded-lg p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">URL Base API v1</div>
                  <div className="text-xs font-mono text-zinc-200 truncate">{baseUrl}/api/v1</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('base-url', `${baseUrl}/api/v1`)}
                  className="p-1.5 text-zinc-400 hover:text-white rounded-md hover:bg-white/[0.05]"
                >
                  {copiedId === 'base-url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="bg-[#111318] border border-white/[0.08] rounded-lg p-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">OpenAPI Spec URL</div>
                  <div className="text-xs font-mono text-zinc-200 truncate">{baseUrl}/api/v1/openapi.json</div>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('openapi-url', `${baseUrl}/api/v1/openapi.json`)}
                  className="p-1.5 text-zinc-400 hover:text-white rounded-md hover:bg-white/[0.05]"
                >
                  {copiedId === 'openapi-url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Create API Key */}
          <div className="bg-[#181a20] border border-white/[0.08] rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Generar nueva API Key</h3>
            <form onSubmit={handleCreateKey} className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  required
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="Nombre (ej. Agente Guionista / Nexus KPIs)"
                  className="flex-1 bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Generar API Key
                </button>
              </div>

              {flatPages.length > 0 && (
                <div>
                  <div className="text-[11px] text-zinc-400 mb-1.5">
                    Restringir a páginas/tableros concretos (opcional; vacío = todo el espacio):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {flatPages.map((p) => {
                      const active = selectedScopes.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            setSelectedScopes((prev) =>
                              active ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                            )
                          }
                          className={`px-2 py-1 text-[11px] rounded-md border transition ${
                            active
                              ? 'bg-[#5865f2]/20 border-[#5865f2]/50 text-white'
                              : 'bg-[#111318] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {p.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </form>

            {createdPlainKey && (
              <div className="p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="text-xs font-medium text-emerald-300">
                  API Key generada. Cópiala ahora — por seguridad no volverá a mostrarse completa:
                </div>
                <div className="flex items-center gap-2 bg-[#111318] border border-emerald-500/20 rounded-md px-3 py-2">
                  <code className="text-xs font-mono text-emerald-200 flex-1 break-all">
                    {createdPlainKey}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('plain-key', createdPlainKey)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-md shrink-0"
                  >
                    {copiedId === 'plain-key' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copiar
                  </button>
                </div>
              </div>
            )}

            {/* Existing Keys List */}
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] pt-2">
              {apiKeys.length === 0 ? (
                <p className="py-4 text-xs text-zinc-500">No hay API Keys generadas en este espacio.</p>
              ) : (
                apiKeys.map((k) => (
                  <div key={k.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-white">{k.name}</span>
                        {k.revokedAt ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-500/15 text-red-300">
                            Revocada
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            Activa
                          </span>
                        )}
                        {k.scopedPageIds && k.scopedPageIds.length > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400">
                            {k.scopedPageIds.length} páginas restringidas
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                        {k.keyPrefix} · Creada {new Date(k.createdAt).toLocaleDateString()}
                        {k.lastUsedAt && ` · Último uso: ${new Date(k.lastUsedAt).toLocaleString()}`}
                      </div>
                    </div>

                    {!k.revokedAt && (
                      <button
                        type="button"
                        onClick={() => handleRevokeKey(k.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs text-red-400 hover:bg-red-500/10 rounded-md"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Revocar
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Curl examples */}
          <div className="bg-[#181a20] border border-white/[0.08] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-[#818cf8]" />
                <h3 className="text-sm font-semibold text-white">Ejemplos curl listos para copiar</h3>
              </div>
              <button
                type="button"
                onClick={() => copyText('curl', curlExamples)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#111318] border border-white/[0.08] text-zinc-300 hover:text-white rounded-md"
              >
                {copiedId === 'curl' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                Copiar curl
              </button>
            </div>
            <pre className="bg-[#0d0f14] border border-white/[0.08] rounded-lg p-4 text-[11px] font-mono text-zinc-300 overflow-x-auto leading-relaxed">
              {curlExamples}
            </pre>
          </div>
        </div>
      )}

      {tab === 'general' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveGeneral}
            className="bg-[#181a20] border border-white/[0.08] rounded-xl p-5 space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Nombre del espacio
              </label>
              <input
                type="text"
                required
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#5865f2]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Descripción</label>
              <textarea
                rows={3}
                value={wsDesc}
                onChange={(e) => setWsDesc(e.target.value)}
                className="w-full bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#5865f2]"
              />
            </div>
            <button
              type="submit"
              disabled={savingWs}
              className="px-4 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
            >
              {savingWs ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </form>

          <div className="bg-red-500/5 border border-red-500/20 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-red-300">Eliminar espacio</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Elimina permanentemente este espacio, todas sus páginas, tableros, ítems y API Keys.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (confirm(`¿Eliminar el espacio "${workspace.name}" y todos sus datos?`)) {
                  await api.deleteWorkspace(workspace.id);
                  onWorkspaceDeleted(workspace.id);
                }
              }}
              className="px-3.5 py-2 text-xs font-medium bg-red-600 hover:bg-red-500 text-white rounded-lg shrink-0"
            >
              Eliminar espacio
            </button>
          </div>
        </div>
      )}

      {tab === 'users' && user.role === 'admin' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateUser}
            className="bg-[#181a20] border border-white/[0.08] rounded-xl p-5 space-y-3"
          >
            <h3 className="text-sm font-semibold text-white">Crear nuevo usuario</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="email"
                required
                value={newUserEmail}
                onChange={(e) => setNewUserEmail(e.target.value)}
                placeholder="email@empresa.com"
                className="bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
              />
              <input
                type="text"
                value={newUserName}
                onChange={(e) => setNewUserName(e.target.value)}
                placeholder="Nombre"
                className="bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newUserPass}
                onChange={(e) => setNewUserPass(e.target.value)}
                placeholder="Contraseña (mín. 6)"
                className="bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
              />
              <select
                value={newUserRole}
                onChange={(e) => setNewUserRole(e.target.value as 'member' | 'admin')}
                className="bg-[#111318] border border-white/[0.08] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#5865f2]"
              >
                <option value="member">Miembro</option>
                <option value="admin">Administrador</option>
              </select>
            </div>
            {userMsg && <div className="text-xs text-indigo-300">{userMsg}</div>}
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium bg-[#5865f2] hover:bg-[#4752c4] text-white rounded-lg"
            >
              Crear usuario
            </button>
          </form>

          <div className="bg-[#181a20] border border-white/[0.08] rounded-xl divide-y divide-white/[0.06]">
            {users.map((u) => (
              <div key={u.id} className="px-5 py-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-white">{u.name}</div>
                  <div className="text-zinc-500">{u.email}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300 uppercase text-[10px]">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
