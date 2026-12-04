import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';
import {
  checkUserDeletionAllowed,
  checkUserRoleChangeAllowed,
  normalizeUserEmail,
  validatePasswordChangeInput,
  validateUserAccountInput,
} from '../lib/authValidation.ts';
import type { AppUser, UserRole } from '../types/fleet.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const firebaseConfigPath = path.resolve(__dirname, '../../firebase-applet-config.json');
const firebaseFallbackSecret = fs.existsSync(firebaseConfigPath)
  ? (() => {
      const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as {
        projectId?: string;
        apiKey?: string;
      };
      return `fleet-${cfg.projectId || 'local'}-${cfg.apiKey || 'key'}`;
    })()
  : 'fleet-local-session-secret';

const TOKEN_SECRET = process.env.SESSION_SECRET || firebaseFallbackSecret;

function mapRowToAppUser(row: typeof users.$inferSelect): AppUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    name: row.name,
    role: row.role as UserRole,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createStaffToken(user: AppUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid: user.uid,
      email: user.email,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  return `staff.${payload}.${sig}`;
}

export function verifyStaffToken(
  token: string
): { uid: string; email: string; role: UserRole } | null {
  if (!token.startsWith('staff.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return { uid: parsed.uid, email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

export async function getUserByUid(uid: string): Promise<AppUser | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid));
    if (!rows[0]) return null;
    return mapRowToAppUser(rows[0]);
  } catch (error) {
    console.error('Database error in getUserByUid:', error);
    throw new Error('Gagal memuat pengguna.', { cause: error });
  }
}

export async function verifyStaffLogin(
  email: string,
  password: string
): Promise<{ user: AppUser; token: string } | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizeUserEmail(email)));
    const record = rows[0];
    if (!record || !record.passwordHash) return null;
    if (!verifyPassword(password, record.passwordHash)) return null;

    const appUser = mapRowToAppUser(record);
    return { user: appUser, token: createStaffToken(appUser) };
  } catch (error) {
    console.error('Database error in verifyStaffLogin:', error);
    throw new Error('Gagal melakukan autentikasi pengguna.', { cause: error });
  }
}

export async function getAuthSetupStatus(): Promise<{ allowInitialSetup: boolean }> {
  try {
    const rows = await db.select().from(users);
    if (rows.length === 0) {
      return { allowInitialSetup: true };
    }
    const hasCustomAdmin = rows.some(
      (r) => r.role === 'admin' && !r.uid.startsWith('staff-')
    );
    if (hasCustomAdmin) {
      return { allowInitialSetup: false };
    }
    const defaultAdmin = rows.find((r) => r.uid === 'staff-admin');
    if (
      defaultAdmin &&
      defaultAdmin.passwordHash &&
      verifyPassword('admin123', defaultAdmin.passwordHash)
    ) {
      return { allowInitialSetup: true };
    }
    return { allowInitialSetup: false };
  } catch (error) {
    console.error('Database error in getAuthSetupStatus:', error);
    return { allowInitialSetup: false };
  }
}

export async function registerInitialAdmin(input: {
  name: string;
  email: string;
  password: string;
  removeSeededAccounts?: boolean;
}): Promise<{ user: AppUser; token: string }> {
  const status = await getAuthSetupStatus();
  if (!status.allowInitialSetup) {
    throw new Error(
      'Akun admin utama sudah dibuat. Silakan masuk atau minta Admin menambahkan akun Anda.'
    );
  }

  const validationError = validateUserAccountInput(
    { ...input, role: 'admin' },
    { requirePassword: true }
  );
  if (validationError) {
    throw new Error(validationError);
  }

  const normalizedEmail = normalizeUserEmail(input.email);
  if (input.removeSeededAccounts) {
    await db
      .delete(users)
      .where(inArray(users.uid, ['staff-admin', 'staff-planner', 'staff-viewer']));
  }

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail));
  if (existing.length > 0) {
    throw new Error('Email tersebut sudah terdaftar.');
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: `user-${crypto.randomUUID()}`,
      email: normalizedEmail,
      name: input.name.trim(),
      role: 'admin',
      passwordHash: hashPassword(input.password),
    })
    .returning();

  const appUser = mapRowToAppUser(inserted[0]);
  return { user: appUser, token: createStaffToken(appUser) };
}

export async function listUsers(): Promise<AppUser[]> {
  try {
    const rows = await db.select().from(users).orderBy(asc(users.id));
    return rows.map(mapRowToAppUser);
  } catch (error) {
    console.error('Database error in listUsers:', error);
    throw new Error('Gagal memuat daftar pengguna.', { cause: error });
  }
}

export async function createStaffUser(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<AppUser> {
  const validationError = validateUserAccountInput(input, { requirePassword: true });
  if (validationError) {
    throw new Error(validationError);
  }

  const normalizedEmail = normalizeUserEmail(input.email);
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizedEmail));
  if (existing.length > 0) {
    throw new Error('Email sudah digunakan oleh akun lain.');
  }

  const inserted = await db
    .insert(users)
    .values({
      uid: `user-${crypto.randomUUID()}`,
      email: normalizedEmail,
      name: input.name.trim(),
      role: input.role,
      passwordHash: hashPassword(input.password),
    })
    .returning();

  return mapRowToAppUser(inserted[0]);
}

export async function updateStaffUser(
  userId: number,
  input: { name: string; email: string; role: UserRole }
): Promise<AppUser> {
  const validationError = validateUserAccountInput(input, { requirePassword: false });
  if (validationError) {
    throw new Error(validationError);
  }

  const allRows = await db.select().from(users);
  const roleCheck = checkUserRoleChangeAllowed(
    allRows.map((r) => ({ id: r.id, role: r.role as UserRole })),
    userId,
    input.role
  );
  if (!roleCheck.allowed) {
    throw new Error(roleCheck.reason || 'Peran tidak dapat diubah.');
  }

  const normalizedEmail = normalizeUserEmail(input.email);
  const conflict = await db
    .select()
    .from(users)
    .where(and(eq(users.email, normalizedEmail), ne(users.id, userId)));
  if (conflict.length > 0) {
    throw new Error('Email sudah digunakan oleh akun lain.');
  }

  const updated = await db
    .update(users)
    .set({
      name: input.name.trim(),
      email: normalizedEmail,
      role: input.role,
    })
    .where(eq(users.id, userId))
    .returning();

  if (!updated[0]) {
    throw new Error('Pengguna tidak ditemukan.');
  }
  return mapRowToAppUser(updated[0]);
}

export async function updateUserRole(userId: number, role: UserRole): Promise<AppUser> {
  const allRows = await db.select().from(users);
  const roleCheck = checkUserRoleChangeAllowed(
    allRows.map((r) => ({ id: r.id, role: r.role as UserRole })),
    userId,
    role
  );
  if (!roleCheck.allowed) {
    throw new Error(roleCheck.reason || 'Peran tidak dapat diubah.');
  }

  const updated = await db
    .update(users)
    .set({ role })
    .where(eq(users.id, userId))
    .returning();
  if (!updated[0]) {
    throw new Error('Pengguna tidak ditemukan.');
  }
  return mapRowToAppUser(updated[0]);
}

export async function resetUserPassword(
  userId: number,
  newPassword: string
): Promise<void> {
  const err = validatePasswordChangeInput(
    { newPassword },
    { requireCurrentPassword: false }
  );
  if (err) {
    throw new Error(err);
  }

  const updated = await db
    .update(users)
    .set({ passwordHash: hashPassword(newPassword) })
    .where(eq(users.id, userId))
    .returning();

  if (!updated[0]) {
    throw new Error('Pengguna tidak ditemukan.');
  }
}

export async function changeOwnPassword(
  userId: number,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const err = validatePasswordChangeInput(
    { currentPassword, newPassword },
    { requireCurrentPassword: true }
  );
  if (err) {
    throw new Error(err);
  }

  const rows = await db.select().from(users).where(eq(users.id, userId));
  const record = rows[0];
  if (!record || !record.passwordHash) {
    throw new Error('Akun pengguna tidak ditemukan.');
  }
  if (!verifyPassword(currentPassword, record.passwordHash)) {
    throw new Error('Kata sandi saat ini tidak sesuai.');
  }

  await db
    .update(users)
    .set({ passwordHash: hashPassword(newPassword) })
    .where(eq(users.id, userId));
}

export async function deleteStaffUser(
  userId: number,
  actingUserId: number
): Promise<void> {
  const allRows = await db.select().from(users);
  const check = checkUserDeletionAllowed(
    allRows.map((r) => ({ id: r.id, role: r.role as UserRole })),
    userId,
    actingUserId
  );
  if (!check.allowed) {
    throw new Error(check.reason || 'Pengguna tidak dapat dihapus.');
  }

  await db.delete(users).where(eq(users.id, userId));
}
