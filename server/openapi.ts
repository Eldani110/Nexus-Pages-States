export function buildOpenApiSpec(baseUrl: string) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Nexus Pages & States — Agent REST API v1',
      version: '1.0.0',
      description:
        'API REST multi-espacio optimizada para Agentes de IA y KPIs de Nexus Agents. Autenticación por API Key aislada al espacio dueño.',
    },
    servers: [{ url: baseUrl }],
    security: [{ BearerAuth: [] }, { ApiKeyHeader: [] }],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Authorization: Bearer sk_<slug>_<random>',
        },
        ApiKeyHeader: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'X-API-Key: sk_<slug>_<random>',
        },
      },
      schemas: {
        PageCreate: {
          type: 'object',
          required: ['title', 'type'],
          properties: {
            title: { type: 'string' },
            type: { type: 'string', enum: ['hub', 'doc', 'board'] },
            parentId: { type: 'string', nullable: true },
            slug: { type: 'string' },
            icon: { type: 'string' },
            contentMarkdown: { type: 'string' },
            template: {
              type: 'string',
              enum: ['idea_bank', 'video_catalog', 'pipeline_crm', 'blank'],
            },
            boardConfig: { type: 'object' },
          },
        },
        SessionCreate: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            date: { type: 'string', example: '2026-12-29' },
            area: { type: 'string', example: 'Impulse Entrepreneur' },
            externalRunId: { type: 'string' },
            notes: { type: 'string' },
          },
        },
        ItemCreate: {
          type: 'object',
          required: ['title'],
          properties: {
            title: { type: 'string' },
            status: { type: 'string' },
            sessionId: { type: 'string', nullable: true },
            fields: { type: 'object', additionalProperties: true },
            bodyMarkdown: { type: 'string' },
            rejectionReason: { type: 'string', nullable: true },
            skipIfDuplicate: { type: 'boolean' },
          },
        },
        BatchItemsCreate: {
          type: 'object',
          required: ['items'],
          properties: {
            sessionId: { type: 'string', nullable: true },
            sessionTitle: { type: 'string' },
            sessionDate: { type: 'string' },
            sessionArea: { type: 'string' },
            externalRunId: { type: 'string' },
            sessionNotes: { type: 'string' },
            autoCreateSession: { type: 'boolean' },
            dedupe: { type: 'boolean' },
            items: {
              type: 'array',
              items: { $ref: '#/components/schemas/ItemCreate' },
            },
          },
        },
        CheckDuplicatesRequest: {
          type: 'object',
          required: ['candidates'],
          properties: {
            candidates: { type: 'array', items: { type: 'string' } },
            fieldFilter: { type: 'object', additionalProperties: { type: 'string' } },
          },
        },
      },
    },
    paths: {
      '/api/v1/tree': {
        get: {
          summary: 'Obtener árbol jerárquico de páginas y tableros del espacio',
          responses: { '200': { description: 'Árbol de páginas con configuración de tableros' } },
        },
      },
      '/api/v1/pages': {
        post: {
          summary: 'Crear una página (hub, doc o board)',
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/PageCreate' } } },
          },
          responses: { '201': { description: 'Página creada' } },
        },
      },
      '/api/v1/pages/{idOrSlug}': {
        get: {
          summary: 'Obtener detalle de una página por ID o slug',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Página completa' } },
        },
        patch: {
          summary: 'Actualizar página',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Página actualizada' } },
        },
        delete: {
          summary: 'Eliminar página',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Página eliminada' } },
        },
      },
      '/api/v1/boards/{idOrSlug}/summary': {
        get: {
          summary: 'Resumen compacto anti-repetición de ítems del tablero',
          parameters: [
            { name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'category', in: 'query', schema: { type: 'string' } },
            { name: 'sessionId', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 500 } },
          ],
          responses: { '200': { description: 'Lista compacta de ítems sin bodyMarkdown' } },
        },
      },
      '/api/v1/boards/{idOrSlug}/check-duplicates': {
        post: {
          summary: 'Verificar títulos candidatos contra el historial completo del tablero',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CheckDuplicatesRequest' },
              },
            },
          },
          responses: { '200': { description: 'Resultados de similitud y duplicados' } },
        },
      },
      '/api/v1/boards/{idOrSlug}/sessions': {
        get: {
          summary: 'Listar sesiones / lotes por fecha del tablero',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Lista de sesiones con conteos por categoría' } },
        },
        post: {
          summary: 'Crear una nueva sesión / lote',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/SessionCreate' } },
            },
          },
          responses: { '201': { description: 'Sesión creada' } },
        },
      },
      '/api/v1/boards/{idOrSlug}/items': {
        get: {
          summary: 'Listar ítems del tablero con filtros combinables',
          parameters: [
            { name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
            { name: 'category', in: 'query', schema: { type: 'string' } },
            { name: 'sessionId', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
            { name: 'includeBody', in: 'query', schema: { type: 'boolean', default: true } },
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
            { name: 'offset', in: 'query', schema: { type: 'integer' } },
          ],
          responses: { '200': { description: 'Lista de ítems' } },
        },
        post: {
          summary: 'Crear un ítem en el tablero',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/ItemCreate' } } },
          },
          responses: { '201': { description: 'Ítem creado' } },
        },
      },
      '/api/v1/boards/{idOrSlug}/items/batch': {
        post: {
          summary: 'Crear un lote de ítems en 1 llamada con sesión automática y deduplicación',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: {
              'application/json': { schema: { $ref: '#/components/schemas/BatchItemsCreate' } },
            },
          },
          responses: { '201': { description: 'Resumen de sesión, creados y duplicados omitidos' } },
        },
      },
      '/api/v1/items/{id}': {
        get: {
          summary: 'Leer ficha completa de un ítem (campos + bodyMarkdown)',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Ítem completo' } },
        },
        patch: {
          summary: 'Actualizar estado, campos, bodyMarkdown o motivo de descarte',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Ítem actualizado' } },
        },
        delete: {
          summary: 'Eliminar un ítem',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Ítem eliminado' } },
        },
      },
      '/api/v1/boards/{idOrSlug}/metrics': {
        get: {
          summary: 'Métricas numéricas planas del tablero para KPIs',
          parameters: [{ name: 'idOrSlug', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { '200': { description: 'Métricas del tablero' } },
        },
      },
    },
  };
}
