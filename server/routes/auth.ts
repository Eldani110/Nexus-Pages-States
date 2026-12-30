import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { getStore } from '../store/index.js';
import { requireUser, signToken, type AuthUser } from '../middleware/auth.js';
import { slugify } from '../utils/slug.js';

export const authRouter = Router();

async function ensureUniqueWorkspaceSlug(desired: string): Promise<string> {
  const store = getStore();
  const base = slugify(desired);
  let candidate = base;
  let counter = 2;
  while (await store.getWorkspaceBySlug(candidate)) {
    candidate = `${base}-${counter++}`;
  }
  return candidate;
}

export async function createWorkspaceForUser(
  userId: string,
  name: string,
  description = ''
): Promise<{
  id: string;
  name: string;
  slug: string;
  description: string;
  ownerId: string;
  role: 'owner';
  createdAt: string;
  updatedAt: string;
}> {
  const store = getStore();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const slug = await ensureUniqueWorkspaceSlug(name);

  await store.createWorkspace(
    {
      id,
      name: name.trim(),
      slug,
      description: description.trim(),
      ownerId: userId,
      createdAt: now,
      updatedAt: now,
    },
    {
      workspaceId: id,
      userId,
      role: 'owner',
      createdAt: now,
    }
  );

  return {
    id,
    name: name.trim(),
    slug,
    description: description.trim(),
    ownerId: userId,
    role: 'owner',
    createdAt: now,
    updatedAt: now,
  };
}

export async function seedInitialAdmin(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!email || !password) return;

  const store = getStore();
  const existing = await store.getUserByEmail(email);
  if (existing) return;

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const passwordHash = bcrypt.hashSync(password, 10);
  const name = process.env.ADMIN_NAME?.trim() || 'Admin';

  await store.createUser({
    id,
    email,
    name,
    passwordHash,
    role: 'admin',
    createdAt: now,
  });

  await createWorkspaceForUser(id, 'Principal', 'Espacio principal de trabajo');
}

authRouter.get('/setup-status', async (_req, res) => {
  const cnt = await getStore().countUsers();
  res.json({ hasUsers: cnt > 0 });
});

authRouter.post('/register', async (req, res) => {
  const { email, password, name, workspaceName } = req.body as {
    email?: string;
    password?: string;
    name?: string;
    workspaceName?: string;
  };

  if (!email || !password || password.length < 6) {
    res.status(400).json({ error: 'Email y contraseña (mín. 6 caracteres) son requeridos' });
    return;
  }

  const store = getStore();
  const normalizedEmail = email.trim().toLowerCase();
  const exists = await store.getUserByEmail(normalizedEmail);
  if (exists) {
    res.status(409).json({ error: 'Ya existe una cuenta con ese email' });
    return;
  }

  const userCount = await store.countUsers();
  const role: 'admin' | 'member' = userCount === 0 ? 'admin' : 'member';
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const displayName = (name?.trim() || normalizedEmail.split('@')[0]) ?? 'Usuario';
  const passwordHash = bcrypt.hashSync(password, 10);

  await store.createUser({
    id,
    email: normalizedEmail,
    name: displayName,
    passwordHash,
    role,
    createdAt: now,
  });

  const wsName = workspaceName?.trim() || 'Mi Espacio';
  const workspace = await createWorkspaceForUser(id, wsName, 'Espacio de trabajo');

  const user: AuthUser = { id, email: normalizedEmail, name: displayName, role };
  const token = signToken(user);

  res.status(201).json({
    token,
    user: { ...user, createdAt: now },
    workspace,
  });
});

authRouter.post('/login', async (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email y contraseña requeridos' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const row = await getStore().getUserByEmail(normalizedEmail);
  if (!row || !bcrypt.compareSync(password, row.passwordHash)) {
    res.status(401).json({ error: 'Credenciales inválidas' });
    return;
  }

  const user: AuthUser = { id: row.id, email: row.email, name: row.name, role: row.role };
  const token = signToken(user);

  res.json({
    token,
    user: { ...user, createdAt: row.createdAt },
  });
});

authRouter.get('/me', requireUser, async (req, res) => {
  const user = req.user!;
  const workspaces = await getStore().listWorkspacesForUser(user.id);
  res.json({ user, workspaces });
});

authRouter.get('/users', requireUser, async (req, res) => {
  if (req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Solo administradores pueden listar usuarios' });
    return;
  }
  const users = (await getStore().listUsers()).map((u) => ({
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    createdAt: u.createdAt,
  }));
  res.json({ users });
});

authRouter.post('/users', requireUser, async (req, res) => {
  if (req.user!.role !== 'admin') {
    res.status(403).json({ error: 'Solo administradores pueden crear usuarios' });
    return;
  }
  const { email, password, name, role } = req.body as {
    email?: string;
    password?: string;
    name?: string;
    role?: 'admin' | 'member';
  };
  if (!email || !password || password.length < 6) {
    res.status(400).json({ error: 'Email y contraseña (mín. 6 caracteres) son requeridos' });
    return;
  }
  const store = getStore();
  const normalizedEmail = email.trim().toLowerCase();
  if (await store.getUserByEmail(normalizedEmail)) {
    res.status(409).json({ error: 'Ya existe un usuario con ese email' });
    return;
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const displayName = (name?.trim() || normalizedEmail.split('@')[0]) ?? 'Usuario';
  const assignedRole = role === 'admin' ? 'admin' : 'member';
  const passwordHash = bcrypt.hashSync(password, 10);

  await store.createUser({
    id,
    email: normalizedEmail,
    name: displayName,
    passwordHash,
    role: assignedRole,
    createdAt: now,
  });

  await createWorkspaceForUser(id, `${displayName} · Espacio`, 'Espacio personal');

  res.status(201).json({
    user: { id, email: normalizedEmail, name: displayName, role: assignedRole, createdAt: now },
  });
});
