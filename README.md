# Nexus Pages & States

Aplicación web autoalojable y multi-espacio de **Páginas Markdown** + **Tableros de Estado configurables** con **Sesiones por fecha**, **Modo Triaje humano** y **API REST v1 diseñada para Agentes de IA y KPIs de Nexus Agents**.

## Stack ultra-liviano
- **Backend**: Node.js 22 + Express + TypeScript + SQLite (`better-sqlite3` en modo WAL en `/data/states.db`).
- **Frontend**: React 18 + Vite + TypeScript + Tailwind CSS + Lucide Icons + `react-markdown` + `remark-gfm`.
- **Docker**: `Dockerfile` multi-stage + `docker-compose.yml` con volumen persistente `/data` y healthcheck en `GET /health`.

## Desarrollo local
```bash
npm install
npm run dev
```
- Frontend Vite: `http://localhost:5173`
- Backend Express: `http://localhost:4100`

## Producción / Docker
```bash
cp .env.example .env
docker compose up -d --build
```
La aplicación quedará disponible en `http://localhost:4100` (configurable mediante `PORT`).

## Scripts npm
- `npm run dev` — inicia backend (`tsx watch`) y frontend (`vite`) en paralelo.
- `npm run build` — compila frontend (`dist/client`) y backend (`dist/server`).
- `npm run start` — ejecuta el servidor en producción sirviendo la API y el frontend compilado.
- `npm run typecheck` — ejecuta `tsc --noEmit` en modo estricto.

## API REST v1 para Agentes de IA
Autenticación con `Authorization: Bearer sk_<slug>_<random>` o `X-API-Key: sk_<slug>_<random>`:
- `GET /api/v1/openapi.json` — Especificación OpenAPI 3.0 autogenerada.
- `GET /api/v1/tree` — Árbol de páginas y tableros del espacio.
- `GET|POST|PATCH|DELETE /api/v1/pages` — Gestión de Hubs, Documentos Markdown y Tableros.
- `GET /api/v1/boards/:idOrSlug/summary` — Resumen compacto anti-repetición sin `bodyMarkdown`.
- `POST /api/v1/boards/:idOrSlug/check-duplicates` — Detección de duplicados/similares (normalización + Jaccard/Dice).
- `GET|POST /api/v1/boards/:idOrSlug/sessions` — Sesiones / Lotes por fecha.
- `GET|POST /api/v1/boards/:idOrSlug/items` y `POST /api/v1/boards/:idOrSlug/items/batch` — Gestión de ítems y carga masiva con deduplicación.
- `GET|PATCH|DELETE /api/v1/items/:id` — Lectura/edición completa de ficha y Markdown.
- `GET /api/v1/boards/:idOrSlug/metrics` — Métricas KPI planas por estado y categoría.
