import type { UserRole } from '../types/fleet.ts';

export const VALID_USER_ROLES: readonly UserRole[] = ['admin', 'planner', 'viewer'];

export function normalizeUserEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeUserEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function isValidUserRole(role: string): role is UserRole {
  return VALID_USER_ROLES.includes(role as UserRole);
}

export function validateUserAccountInput(
  input: {
    name?: string;
    email?: string;
    password?: string;
    role?: string;
  },
  options: { requirePassword: boolean }
): string | null {
  const name = String(input.name || '').trim();
  if (name.length < 2) {
    return 'Nama lengkap minimal 2 karakter.';
  }
  const email = normalizeUserEmail(input.email || '');
  if (!isValidEmail(email)) {
    return 'Format email tidak valid.';
  }
  if (!isValidUserRole(String(input.role || ''))) {
    return 'Peran pengguna harus admin, planner, atau viewer.';
  }
  if (options.requirePassword) {
    const password = String(input.password || '');
    if (password.length < 6) {
      return 'Kata sandi minimal 6 karakter.';
    }
  }
  return null;
}

export function validatePasswordChangeInput(
  input: {
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  },
  options: { requireCurrentPassword: boolean }
): string | null {
  if (options.requireCurrentPassword && !String(input.currentPassword || '')) {
    return 'Kata sandi saat ini wajib diisi.';
  }
  const next = String(input.newPassword || '');
  if (next.length < 6) {
    return 'Kata sandi baru minimal 6 karakter.';
  }
  if (
    input.confirmPassword !== undefined &&
    next !== String(input.confirmPassword)
  ) {
    return 'Konfirmasi kata sandi baru tidak cocok.';
  }
  return null;
}

export function checkUserDeletionAllowed(
  allUsers: Array<{ id: number; role: UserRole }>,
  targetUserId: number,
  actingUserId: number
): { allowed: boolean; reason?: string } {
  if (targetUserId === actingUserId) {
    return {
      allowed: false,
      reason: 'Akun yang sedang dipakai masuk tidak dapat dihapus.',
    };
  }
  const target = allUsers.find((u) => u.id === targetUserId);
  if (!target) {
    return { allowed: false, reason: 'Pengguna tidak ditemukan.' };
  }
  if (target.role === 'admin') {
    const remainingAdmins = allUsers.filter(
      (u) => u.id !== targetUserId && u.role === 'admin'
    );
    if (remainingAdmins.length === 0) {
      return {
        allowed: false,
        reason: 'Minimal harus tersisa satu akun Admin aktif.',
      };
    }
  }
  return { allowed: true };
}

export function checkUserRoleChangeAllowed(
  allUsers: Array<{ id: number; role: UserRole }>,
  targetUserId: number,
  nextRole: UserRole
): { allowed: boolean; reason?: string } {
  const target = allUsers.find((u) => u.id === targetUserId);
  if (!target) {
    return { allowed: false, reason: 'Pengguna tidak ditemukan.' };
  }
  if (target.role === 'admin' && nextRole !== 'admin') {
    const remainingAdmins = allUsers.filter(
      (u) => u.id !== targetUserId && u.role === 'admin'
    );
    if (remainingAdmins.length === 0) {
      return {
        allowed: false,
        reason: 'Tidak dapat menurunkan peran Admin terakhir.',
      };
    }
  }
  return { allowed: true };
}
