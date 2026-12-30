import type { BoardConfig, BoardTemplateId } from './types.js';

export interface BoardTemplateDefinition {
  id: BoardTemplateId;
  name: string;
  description: string;
  icon: string;
  config: BoardConfig;
}

export const BOARD_TEMPLATES: Record<BoardTemplateId, BoardTemplateDefinition> = {
  idea_bank: {
    id: 'idea_bank',
    name: 'Banco de Ideas',
    description: 'Filtrado humano, sesiones por fecha y control anti-repetición para agentes de IA.',
    icon: 'lightbulb',
    config: {
      template: 'idea_bank',
      useSessions: true,
      statuses: [
        { id: 'por_filtrar', label: 'Por filtrar', color: '#f59e0b', order: 0, category: 'inbox' },
        { id: 'aprobada', label: 'Aprobada', color: '#10b981', order: 1, category: 'approved' },
        { id: 'en_produccion', label: 'En producción', color: '#5865f2', order: 2, category: 'in_progress' },
        { id: 'publicada', label: 'Publicada', color: '#06b6d4', order: 3, category: 'done' },
        { id: 'descartada', label: 'Descartada', color: '#ef4444', order: 4, category: 'rejected' },
      ],
      fields: [
        { id: 'canal_area', name: 'Canal / Área', type: 'text', required: false },
        { id: 'serie', name: 'Serie', type: 'text', required: false },
        { id: 'angulo_gancho', name: 'Ángulo / Gancho', type: 'textarea', required: false },
        { id: 'prioridad', name: 'Prioridad', type: 'select', options: ['Alta', 'Media', 'Baja'], required: false },
        { id: 'motivo_descarte', name: 'Motivo de descarte', type: 'textarea', required: false },
      ],
    },
  },
  video_catalog: {
    id: 'video_catalog',
    name: 'Catálogo de Videos',
    description: 'Seguimiento de producción audiovisual, publicación e indexado interno.',
    icon: 'video',
    config: {
      template: 'video_catalog',
      useSessions: false,
      statuses: [
        { id: 'en_guion', label: 'En guion', color: '#f59e0b', order: 0, category: 'inbox' },
        { id: 'grabado', label: 'Grabado', color: '#a855f7', order: 1, category: 'review' },
        { id: 'editado', label: 'Editado', color: '#5865f2', order: 2, category: 'in_progress' },
        { id: 'publicado', label: 'Publicado', color: '#10b981', order: 3, category: 'done' },
        { id: 'indexado', label: 'Indexado', color: '#06b6d4', order: 4, category: 'done' },
      ],
      fields: [
        { id: 'canal', name: 'Canal', type: 'text', required: false },
        { id: 'url', name: 'URL', type: 'url', required: false },
        { id: 'fecha_publicacion', name: 'Fecha publicación', type: 'date', required: false },
        { id: 'enlazado_interno', name: 'Enlazado interno', type: 'checkbox', required: false },
      ],
    },
  },
  pipeline_crm: {
    id: 'pipeline_crm',
    name: 'Pipeline / CRM',
    description: 'Gestión de patrocinadores, leads y negociaciones comerciales.',
    icon: 'briefcase',
    config: {
      template: 'pipeline_crm',
      useSessions: false,
      statuses: [
        { id: 'nuevo', label: 'Nuevo', color: '#f59e0b', order: 0, category: 'inbox' },
        { id: 'contactado', label: 'Contactado', color: '#3b82f6', order: 1, category: 'review' },
        { id: 'negociando', label: 'Negociando', color: '#a855f7', order: 2, category: 'in_progress' },
        { id: 'cerrado', label: 'Cerrado', color: '#10b981', order: 3, category: 'done' },
        { id: 'descartado', label: 'Descartado', color: '#ef4444', order: 4, category: 'rejected' },
      ],
      fields: [
        { id: 'empresa', name: 'Empresa', type: 'text', required: false },
        { id: 'contacto', name: 'Contacto', type: 'text', required: false },
        { id: 'valor', name: 'Valor (USD)', type: 'number', required: false },
        { id: 'notas', name: 'Notas', type: 'textarea', required: false },
      ],
    },
  },
  blank: {
    id: 'blank',
    name: 'Tablero en blanco',
    description: 'Esquema mínimo listo para personalizar estados y campos a tu medida.',
    icon: 'layout-grid',
    config: {
      template: 'blank',
      useSessions: false,
      statuses: [
        { id: 'pendiente', label: 'Pendiente', color: '#f59e0b', order: 0, category: 'inbox' },
        { id: 'en_curso', label: 'En curso', color: '#5865f2', order: 1, category: 'in_progress' },
        { id: 'completado', label: 'Completado', color: '#10b981', order: 2, category: 'done' },
      ],
      fields: [
        { id: 'notas', name: 'Notas', type: 'textarea', required: false },
      ],
    },
  },
};

export function cloneTemplateConfig(templateId: BoardTemplateId = 'blank'): BoardConfig {
  const tpl = BOARD_TEMPLATES[templateId] ?? BOARD_TEMPLATES.blank;
  return JSON.parse(JSON.stringify(tpl.config)) as BoardConfig;
}
