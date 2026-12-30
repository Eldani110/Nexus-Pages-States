import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore } from './store/index.js';
import { authRouter, seedInitialAdmin } from './routes/auth.js';
import { workspacesRouter } from './routes/workspaces.js';
import { v1Router } from './routes/v1.js';

const app = express();
const PORT = Number(process.env.PORT || 4100);

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Health check endpoint
app.get('/health', async (_req, res) => {
  const store = getStore();
  try {
    await store.healthCheck();
    res.json({
      status: 'ok',
      service: 'nexus-pages-states',
      provider: store.provider,
      target: store.targetInfo,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      status: 'error',
      provider: store.provider,
      error: err instanceof Error ? err.message : 'Database health check failed',
    });
  }
});

// UI & Auth APIs
app.use('/api/auth', authRouter);
app.use('/api/workspaces', workspacesRouter);

// Agent REST API v1
app.use('/api/v1', v1Router);

// Static frontend serving (production build)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistCandidates = [
  path.resolve(process.cwd(), 'dist', 'client'),
  path.resolve(__dirname, '..', '..', 'client'),
];
const clientDist = clientDistCandidates.find((p) => fs.existsSync(path.join(p, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path === '/health') {
      next();
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// JSON 404 for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found' });
});

// Global error handler for async route errors
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Nexus Pages & States] Unhandled error:', err);
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
});

async function start() {
  const store = getStore();
  await store.init();
  await seedInitialAdmin();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Nexus Pages & States] Server listening on http://0.0.0.0:${PORT} (${store.provider} -> ${store.targetInfo})`
    );
  });
}

start().catch((err) => {
  console.error('[Nexus Pages & States] Failed to start server:', err);
  process.exit(1);
});
