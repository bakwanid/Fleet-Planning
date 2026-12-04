import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { ensureSeeded } from './src/db/seed.ts';
import {
  addUnitType,
  addUnitTypeAlias,
  addVendorAlias,
  allocateOrder,
  bulkImportOrders,
  copyPlanFromDate,
  createOrGetShareLink,
  createSingleOrder,
  deleteCustomer,
  deleteOrder,
  deleteUnit,
  deleteUnitType,
  deleteUnitTypeAlias,
  deleteVendor,
  deleteVendorAlias,
  getDashboardSummary,
  getExistingDuplicateKeys,
  getMasterDataBundle,
  importMasterDataFromTemplate,
  getOrders,
  getSharePlanByToken,
  saveImportTemplate,
  unallocateOrder,
  updateOrderFields,
  upsertCustomer,
  upsertUnit,
  upsertVendor,
} from './src/db/repository.ts';
import {
  changeOwnPassword,
  createStaffUser,
  deleteStaffUser,
  getAuthSetupStatus,
  listUsers,
  registerInitialAdmin,
  resetUserPassword,
  updateStaffUser,
  updateUserRole,
  verifyStaffLogin,
} from './src/db/users.ts';
import { requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import { checkUnitRitConflict } from './src/lib/fleetRules.ts';
import type { UserRole } from './src/types/fleet.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));

// Ensure database is seeded lazily on first API request
app.use('/api', async (req, res, next) => {
  if (req.path === '/health') return next();
  try {
    await ensureSeeded();
    next();
  } catch (error) {
    console.error('Seed initialization error:', error);
    res.status(500).json({ error: 'Database belum siap. Silakan coba lagi.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Self-Managed Authentication (Email + Password)
app.get('/api/auth/setup-status', async (_req, res) => {
  try {
    const status = await getAuthSetupStatus();
    res.json(status);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/auth/register-initial', async (req, res) => {
  try {
    const { name, email, password, removeSeededAccounts } = req.body ?? {};
    const result = await registerInitialAdmin({
      name: String(name || ''),
      email: String(email || ''),
      password: String(password || ''),
      removeSeededAccounts: Boolean(removeSeededAccounts),
    });
    res.status(201).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal membuat akun admin.';
    const statusCode = message.includes('sudah dibuat') ? 403 : 400;
    res.status(statusCode).json({ error: message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body ?? {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
    }
    const result = await verifyStaffLogin(String(email), String(password));
    if (!result) {
      return res.status(401).json({ error: 'Email atau kata sandi salah.' });
    }
    res.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal login.';
    res.status(500).json({ error: message });
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.appUser });
});

app.patch('/api/auth/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.appUser) {
      return res.status(401).json({ error: 'Belum terautentikasi.' });
    }
    const { currentPassword, newPassword } = req.body ?? {};
    await changeOwnPassword(
      req.appUser.id,
      String(currentPassword || ''),
      String(newPassword || '')
    );
    res.json({ ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal mengubah kata sandi.';
    res.status(400).json({ error: message });
  }
});

// User Management (Admin only)
app.get('/api/users', requireAuth, requireRole('admin'), async (_req, res) => {
  try {
    const data = await listUsers();
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { name, email, password, role } = req.body ?? {};
    const created = await createStaffUser({
      name: String(name || ''),
      email: String(email || ''),
      password: String(password || ''),
      role: role as UserRole,
    });
    res.status(201).json(created);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal membuat akun.';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/users/:id', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID pengguna tidak valid.' });
    }
    const { name, email, role } = req.body ?? {};
    const updated = await updateStaffUser(id, {
      name: String(name || ''),
      email: String(email || ''),
      role: role as UserRole,
    });
    res.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal memperbarui akun.';
    res.status(400).json({ error: message });
  }
});

app.patch('/api/users/:id/role', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const role = req.body?.role as UserRole;
    if (!['admin', 'planner', 'viewer'].includes(role)) {
      return res.status(400).json({ error: 'Peran tidak valid.' });
    }
    const updated = await updateUserRole(id, role);
    res.json(updated);
  } catch (error: unknown) {
    res.status(400).json({ error: (error as Error).message });
  }
});

app.patch('/api/users/:id/password', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID pengguna tidak valid.' });
    }
    await resetUserPassword(id, String(req.body?.newPassword || ''));
    res.json({ ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal mengatur ulang kata sandi.';
    res.status(400).json({ error: message });
  }
});

app.delete('/api/users/:id', requireAuth, requireRole('admin'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'ID pengguna tidak valid.' });
    }
    await deleteStaffUser(id, req.appUser!.id);
    res.json({ ok: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Gagal menghapus akun.';
    res.status(400).json({ error: message });
  }
});

// Master Data
app.get('/api/master', requireAuth, async (_req, res) => {
  try {
    const bundle = await getMasterDataBundle();
    res.json(bundle);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post(
  '/api/master/vendors',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const { id, name, type, isActive, notes } = req.body ?? {};
      if (!name?.trim()) {
        return res.status(400).json({ error: 'Nama vendor wajib diisi.' });
      }
      const saved = await upsertVendor({
        id: id ? Number(id) : undefined,
        name,
        type: type === 'On-call' ? 'On-call' : 'Kontrak',
        isActive: isActive !== false,
        notes: notes ?? '',
      });
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.delete(
  '/api/master/vendors/:id',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID vendor tidak valid.' });
      }
      await deleteVendor(id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = (error as Error).message;
      res.status(msg.includes('tidak ditemukan') ? 404 : 500).json({ error: msg });
    }
  }
);

app.post(
  '/api/master/vendor-aliases',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const { alias, vendorId } = req.body ?? {};
      if (!alias?.trim() || !vendorId) {
        return res.status(400).json({ error: 'Alias dan vendor wajib diisi.' });
      }
      const saved = await addVendorAlias(alias, Number(vendorId));
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.delete(
  '/api/master/vendor-aliases/:id',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      await deleteVendorAlias(Number(req.params.id));
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.post(
  '/api/master/unit-types',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const { code, description, defaultMinKoli } = req.body ?? {};
      if (!code?.trim()) {
        return res.status(400).json({ error: 'Kode tipe unit wajib diisi.' });
      }
      const saved = await addUnitType({
        code,
        description: description ?? '',
        defaultMinKoli:
          defaultMinKoli !== null && defaultMinKoli !== undefined && defaultMinKoli !== ''
            ? Number(defaultMinKoli)
            : null,
      });
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.delete(
  '/api/master/unit-types/:id',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID tipe unit tidak valid.' });
      }
      await deleteUnitType(id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = (error as Error).message;
      res.status(msg.includes('tidak ditemukan') ? 404 : 500).json({ error: msg });
    }
  }
);

app.post(
  '/api/master/unit-type-aliases',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const { alias, unitTypeCode } = req.body ?? {};
      if (!alias?.trim() || !unitTypeCode?.trim()) {
        return res.status(400).json({ error: 'Alias dan tipe standar wajib diisi.' });
      }
      const saved = await addUnitTypeAlias(alias, unitTypeCode);
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.delete(
  '/api/master/unit-type-aliases/:id',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      await deleteUnitTypeAlias(Number(req.params.id));
      res.json({ ok: true });
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.post(
  '/api/master/units',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.nopol?.trim() || !body.vendorId || !body.unitType?.trim()) {
        return res.status(400).json({ error: 'Nopol, vendor, dan tipe unit wajib diisi.' });
      }
      const saved = await upsertUnit({
        id: body.id ? Number(body.id) : undefined,
        nopol: body.nopol,
        driverName: body.driverName ?? '',
        driverPhone: body.driverPhone ?? '',
        vendorId: Number(body.vendorId),
        unitType: body.unitType,
        status: body.status === 'maintenance' ? 'maintenance' : 'aktif',
        minKoli:
          body.minKoli !== null && body.minKoli !== undefined && body.minKoli !== ''
            ? Number(body.minKoli)
            : null,
        allowAsGm: Boolean(body.allowAsGm),
        isOnCall: Boolean(body.isOnCall),
        notes: body.notes ?? '',
      });
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.delete(
  '/api/master/units/:id',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID unit tidak valid.' });
      }
      await deleteUnit(id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = (error as Error).message;
      res.status(msg.includes('tidak ditemukan') ? 404 : 500).json({ error: msg });
    }
  }
);

app.post(
  '/api/master/customers',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.name?.trim()) {
        return res.status(400).json({ error: 'Nama customer/project wajib diisi.' });
      }
      const saved = await upsertCustomer({
        id: body.id ? Number(body.id) : undefined,
        name: body.name,
        defaultPickup: body.defaultPickup ?? '',
        routes: Array.isArray(body.routes) ? body.routes : [],
        allowedUnitTypes: Array.isArray(body.allowedUnitTypes)
          ? body.allowedUnitTypes
          : [],
        forbiddenUnitTypes: Array.isArray(body.forbiddenUnitTypes)
          ? body.forbiddenUnitTypes
          : [],
        priorityVendor: body.priorityVendor ?? '',
        defaultLoadingTime: body.defaultLoadingTime ?? '',
        notes: body.notes ?? '',
      });
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

app.delete(
  '/api/master/customers/:id',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID customer tidak valid.' });
      }
      await deleteCustomer(id);
      res.json({ ok: true });
    } catch (error: unknown) {
      const msg = (error as Error).message;
      res.status(msg.includes('tidak ditemukan') ? 404 : 500).json({ error: msg });
    }
  }
);

app.post(
  '/api/master/import-bulk',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const body = req.body ?? {};
      const result = await importMasterDataFromTemplate({
        unitTypes: Array.isArray(body.unitTypes) ? body.unitTypes : [],
        vendors: Array.isArray(body.vendors) ? body.vendors : [],
        units: Array.isArray(body.units) ? body.units : [],
        customers: Array.isArray(body.customers) ? body.customers : [],
      });
      res.json(result);
    } catch (error: unknown) {
      res.status(400).json({ error: (error as Error).message });
    }
  }
);

app.post(
  '/api/master/import-templates',
  requireAuth,
  requireRole('admin', 'planner'),
  async (req, res) => {
    try {
      const { customerName, sheetName, columnMap } = req.body ?? {};
      if (!customerName?.trim() || !columnMap) {
        return res.status(400).json({ error: 'Nama customer dan mapping wajib diisi.' });
      }
      const saved = await saveImportTemplate(customerName, sheetName || 'Data Plan All', columnMap);
      res.json(saved);
    } catch (error: unknown) {
      res.status(500).json({ error: (error as Error).message });
    }
  }
);

// Orders & Import
app.get('/api/orders', requireAuth, async (req, res) => {
  try {
    const planDate = req.query.planDate ? String(req.query.planDate) : undefined;
    const startDate = req.query.startDate ? String(req.query.startDate) : undefined;
    const endDate = req.query.endDate ? String(req.query.endDate) : undefined;
    const list = await getOrders({ planDate, startDate, endDate });
    res.json(list);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.get('/api/orders/duplicate-keys', requireAuth, async (_req, res) => {
  try {
    const keys = await getExistingDuplicateKeys();
    res.json({ keys });
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/orders', requireAuth, requireRole('admin', 'planner'), async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};
    if (!body.planDate || !body.project?.trim() || !body.destination?.trim()) {
      return res.status(400).json({ error: 'Tanggal, project, dan tujuan wajib diisi.' });
    }
    const created = await createSingleOrder(body, req.appUser?.name || 'Planner');
    res.json(created);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/orders/import', requireAuth, requireRole('admin', 'planner'), async (req: AuthRequest, res) => {
  try {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
    if (rows.length === 0) {
      return res.status(400).json({ error: 'Tidak ada baris valid untuk diimpor.' });
    }
    const result = await bulkImportOrders(rows, req.appUser?.name || 'Planner');
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/orders/:id/allocate', requireAuth, requireRole('admin', 'planner'), async (req, res) => {
  try {
    const orderId = Number(req.params.id);
    const {
      unitId,
      rit,
      deliveryDate,
      actualUnit,
      status,
      consoleGroup,
      remarks,
      driverName,
      driverPhone,
      minKoliOverrideReason,
    } = req.body ?? {};
    if (!unitId) {
      return res.status(400).json({ error: 'Unit armada wajib dipilih.' });
    }

    const allDayOrders = await getOrders({ planDate: String(req.body?.planDate || '') });
    const targetOrder = allDayOrders.find((o) => o.id === orderId);
    if (targetOrder) {
      const conflict = checkUnitRitConflict(
        allDayOrders,
        Number(unitId),
        Math.max(1, Number(rit) || 1),
        consoleGroup ?? targetOrder.consoleGroup,
        [orderId]
      );
      if (conflict.hasConflict) {
        return res.status(409).json({ error: conflict.reason });
      }
    }

    const updated = await allocateOrder({
      orderId,
      unitId: Number(unitId),
      rit: Math.max(1, Number(rit) || 1),
      deliveryDate,
      actualUnit,
      status,
      consoleGroup,
      remarks,
      driverName,
      driverPhone,
      minKoliOverrideReason,
    });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/orders/:id/unallocate', requireAuth, requireRole('admin', 'planner'), async (req, res) => {
  try {
    const updated = await unallocateOrder(Number(req.params.id));
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.patch('/api/orders/:id', requireAuth, requireRole('admin', 'planner'), async (req, res) => {
  try {
    const updated = await updateOrderFields(Number(req.params.id), req.body ?? {});
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.delete('/api/orders/:id', requireAuth, requireRole('admin', 'planner'), async (req, res) => {
  try {
    await deleteOrder(Number(req.params.id));
    res.json({ ok: true });
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.post('/api/planning/copy', requireAuth, requireRole('admin', 'planner'), async (req: AuthRequest, res) => {
  try {
    const { sourceDate, targetDate } = req.body ?? {};
    if (!sourceDate || !targetDate) {
      return res.status(400).json({ error: 'Tanggal asal dan tanggal tujuan wajib diisi.' });
    }
    if (sourceDate === targetDate) {
      return res.status(400).json({ error: 'Tanggal asal dan tujuan tidak boleh sama.' });
    }
    const result = await copyPlanFromDate(
      String(sourceDate),
      String(targetDate),
      req.appUser?.name || 'Planner'
    );
    res.json(result);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

// Share links (Create requires auth; View is PUBLIC without login!)
app.post('/api/share', requireAuth, requireRole('admin', 'planner'), async (req: AuthRequest, res) => {
  try {
    const { planDate } = req.body ?? {};
    if (!planDate) {
      return res.status(400).json({ error: 'Tanggal planning wajib diisi.' });
    }
    const link = await createOrGetShareLink(String(planDate), req.appUser?.name || 'Planner');
    res.json(link);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

app.get('/api/share/:token', async (req, res) => {
  try {
    const data = await getSharePlanByToken(String(req.params.token));
    if (!data) {
      return res.status(404).json({ error: 'Tautan planning tidak ditemukan.' });
    }
    res.json(data);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

// Dashboard Utilization
app.get('/api/dashboard', requireAuth, async (req, res) => {
  try {
    const summary = await getDashboardSummary({
      startDate: req.query.startDate ? String(req.query.startDate) : undefined,
      endDate: req.query.endDate ? String(req.query.endDate) : undefined,
      month: req.query.month ? String(req.query.month) : undefined,
      project: req.query.project ? String(req.query.project) : undefined,
      vendor: req.query.vendor ? String(req.query.vendor) : undefined,
      unitType: req.query.unitType ? String(req.query.unitType) : undefined,
      status: req.query.status ? String(req.query.status) : undefined,
    });
    res.json(summary);
  } catch (error: unknown) {
    res.status(500).json({ error: (error as Error).message });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Fleet Planning Harian server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
