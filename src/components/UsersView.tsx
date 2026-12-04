import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  checkUserDeletionAllowed,
  validatePasswordChangeInput,
  validateUserAccountInput,
} from '../lib/authValidation';
import type { AppUser, UserRole } from '../types/fleet';

interface UsersViewProps {
  currentUser: AppUser;
  onCurrentUserUpdated?: (updated: AppUser) => void;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin (Kontrol Penuh)',
  planner: 'Planner (Operasional & Master)',
  viewer: 'Viewer (Lihat Saja)',
};

export const UsersView: React.FC<UsersViewProps> = ({
  currentUser,
  onCurrentUserUpdated,
}) => {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);

  // Create / Edit User modal
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('planner');
  const [formPassword, setFormPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Reset Password modal
  const [passwordModalUser, setPasswordModalUser] = useState<AppUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<AppUser | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listUsers();
      setUsers(list);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pengguna.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreateModal = () => {
    setEditingUser(null);
    setFormName('');
    setFormEmail('');
    setFormRole('planner');
    setFormPassword('');
    setShowFormPassword(false);
    setFormError(null);
    setFormModalOpen(true);
  };

  const openEditModal = (u: AppUser) => {
    setEditingUser(u);
    setFormName(u.name);
    setFormEmail(u.email);
    setFormRole(u.role);
    setFormPassword('');
    setShowFormPassword(false);
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMsg(null);

    const validationError = validateUserAccountInput(
      {
        name: formName,
        email: formEmail,
        password: formPassword,
        role: formRole,
      },
      { requirePassword: !editingUser }
    );
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setFormSubmitting(true);
    try {
      if (editingUser) {
        const updated = await api.updateUser(editingUser.id, {
          name: formName,
          email: formEmail,
          role: formRole,
        });
        setUsers((prev) =>
          prev.map((u) => (u.id === editingUser.id ? updated : u))
        );
        if (updated.id === currentUser.id) {
          onCurrentUserUpdated?.(updated);
        }
        setSuccessMsg(`Akun ${updated.name} berhasil diperbarui.`);
      } else {
        const created = await api.createUser({
          name: formName,
          email: formEmail,
          password: formPassword,
          role: formRole,
        });
        setUsers((prev) => [...prev, created]);
        setSuccessMsg(`Akun baru ${created.name} (${created.email}) berhasil dibuat.`);
      }
      setFormModalOpen(false);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menyimpan data akun.'
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleRoleChange = async (id: number, role: UserRole) => {
    setSavingId(id);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await api.updateUserRole(id, role);
      setUsers((prev) => prev.map((u) => (u.id === id ? updated : u)));
      if (updated.id === currentUser.id) {
        onCurrentUserUpdated?.(updated);
      }
      setSuccessMsg(`Peran ${updated.name} diubah menjadi ${role}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah peran.');
    } finally {
      setSavingId(null);
    }
  };

  const openPasswordModal = (u: AppUser) => {
    setPasswordModalUser(u);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowResetPassword(false);
    setPasswordError(null);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordModalUser) return;
    setPasswordError(null);
    setSuccessMsg(null);

    const err = validatePasswordChangeInput(
      { newPassword, confirmPassword: confirmNewPassword },
      { requireCurrentPassword: false }
    );
    if (err) {
      setPasswordError(err);
      return;
    }

    setPasswordSubmitting(true);
    try {
      await api.resetUserPassword(passwordModalUser.id, newPassword);
      setSuccessMsg(
        `Kata sandi untuk ${passwordModalUser.name} berhasil diperbarui.`
      );
      setPasswordModalUser(null);
    } catch (e: unknown) {
      setPasswordError(
        e instanceof Error ? e.message : 'Gagal mengatur ulang kata sandi.'
      );
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.deleteUser(deleteTarget.id);
      setUsers((prev) => prev.filter((u) => u.id !== deleteTarget.id));
      setSuccessMsg(`Akun ${deleteTarget.name} berhasil dihapus.`);
      setDeleteTarget(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus akun.');
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const adminCount = users.filter((u) => u.role === 'admin').length;
  const plannerCount = users.filter((u) => u.role === 'planner').length;
  const viewerCount = users.filter((u) => u.role === 'viewer').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Manajemen Akun &amp; Hak Akses
          </h2>
          <p className="text-sm text-slate-500">
            Buat akun sendiri, atur kata sandi, ubah peran, atau hapus akun yang tidak dipakai.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          Buat Akun Baru
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Total Akun</p>
          <p className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
            {users.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Admin</p>
          <p className="text-xl font-bold text-blue-700 mt-0.5 tabular-nums">
            {adminCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Planner</p>
          <p className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
            {plannerCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Viewer</p>
          <p className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
            {viewerCount}
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
        >
          {error}
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
        >
          {successMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">
            Memuat daftar akun...
          </div>
        ) : (
          <>
            {/* Mobile card layout */}
            <div className="md:hidden divide-y divide-slate-200">
              {users.map((u) => {
                const delCheck = checkUserDeletionAllowed(
                  users,
                  u.id,
                  currentUser.id
                );
                return (
                  <div key={u.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-slate-900 truncate">
                          {u.name}
                          {u.id === currentUser.id && (
                            <span className="ml-1.5 text-xs text-blue-700 font-normal">
                              (Anda)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 font-mono truncate mt-0.5">
                          {u.email}
                        </p>
                      </div>
                      <select
                        aria-label={`Ubah peran seluler untuk ${u.name}`}
                        value={u.role}
                        disabled={savingId === u.id}
                        onChange={(e) =>
                          handleRoleChange(u.id, e.target.value as UserRole)
                        }
                        className="px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 shrink-0"
                      >
                        <option value="admin">Admin</option>
                        <option value="planner">Planner</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="flex-1 py-1.5 px-2.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openPasswordModal(u)}
                        className="flex-1 py-1.5 px-2.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Sandi
                      </button>
                      <button
                        type="button"
                        disabled={!delCheck.allowed}
                        title={
                          delCheck.allowed
                            ? `Hapus akun ${u.name}`
                            : delCheck.reason
                        }
                        onClick={() => setDeleteTarget(u)}
                        className="flex-1 py-1.5 px-2.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-md inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Hapus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table layout */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 font-medium">
                    <th className="py-3 px-4">Nama</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Peran</th>
                    <th className="py-3 px-4 text-right">Kontrol Akun</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {users.map((u) => {
                    const delCheck = checkUserDeletionAllowed(
                      users,
                      u.id,
                      currentUser.id
                    );
                    return (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {u.name}
                          {u.id === currentUser.id && (
                            <span className="ml-1.5 text-xs text-blue-700 font-normal">
                              (Anda)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono text-xs whitespace-nowrap">
                          {u.email}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Ubah peran untuk ${u.name}`}
                            value={u.role}
                            disabled={savingId === u.id}
                            onChange={(e) =>
                              handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            <option value="admin">Admin</option>
                            <option value="planner">Planner</option>
                            <option value="viewer">Viewer</option>
                          </select>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openPasswordModal(u)}
                              className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                              Sandi
                            </button>
                            <button
                              type="button"
                              disabled={!delCheck.allowed}
                              title={
                                delCheck.allowed
                                  ? `Hapus akun ${u.name}`
                                  : delCheck.reason
                              }
                              onClick={() => setDeleteTarget(u)}
                              className="px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Hapus
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Account Modal */}
      {formModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-form-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3
                id="user-form-title"
                className="text-base font-semibold text-slate-900"
              >
                {editingUser ? `Edit Akun: ${editingUser.name}` : 'Buat Akun Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                aria-label="Tutup"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="user-form-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Nama Lengkap
                </label>
                <input
                  id="user-form-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="user-form-email"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Email
                </label>
                <input
                  id="user-form-email"
                  type="email"
                  required
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="budi@perusahaan.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="user-form-role"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Peran Akses
                </label>
                <select
                  id="user-form-role"
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {(['admin', 'planner', 'viewer'] as UserRole[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
              </div>

              {!editingUser && (
                <div>
                  <label
                    htmlFor="user-form-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Kata Sandi Awal (min. 6 karakter)
                  </label>
                  <div className="relative">
                    <input
                      id="user-form-password"
                      type={showFormPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowFormPassword((prev) => !prev)}
                      aria-label={
                        showFormPassword
                          ? 'Sembunyikan kata sandi'
                          : 'Lihat kata sandi'
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showFormPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={formSubmitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {formSubmitting
                    ? 'Menyimpan...'
                    : editingUser
                      ? 'Simpan Perubahan'
                      : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset User Password Modal */}
      {passwordModalUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-password-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-3">
              <h3
                id="reset-password-title"
                className="text-base font-semibold text-slate-900"
              >
                Atur Kata Sandi: {passwordModalUser.name}
              </h3>
              <button
                type="button"
                onClick={() => setPasswordModalUser(null)}
                aria-label="Tutup"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4 font-mono">
              {passwordModalUser.email}
            </p>

            {passwordError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {passwordError}
              </div>
            )}

            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="reset-new-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Kata Sandi Baru (min. 6 karakter)
                </label>
                <div className="relative">
                  <input
                    id="reset-new-password"
                    type={showResetPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Masukkan kata sandi baru"
                    className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetPassword((prev) => !prev)}
                    aria-label={
                      showResetPassword
                        ? 'Sembunyikan kata sandi'
                        : 'Lihat kata sandi'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showResetPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="reset-confirm-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  id="reset-confirm-password"
                  type={showResetPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalUser(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={passwordSubmitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {passwordSubmitting ? 'Menyimpan...' : 'Simpan Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <h3
              id="delete-user-title"
              className="text-base font-semibold text-slate-900 mb-2"
            >
              Hapus Akun Pengguna
            </h3>
            <p className="text-sm text-slate-600 mb-5">
              Yakin ingin menghapus akun{' '}
              <span className="font-semibold text-slate-900">
                {deleteTarget.name}
              </span>{' '}
              (<span className="font-mono text-xs">{deleteTarget.email}</span>)?
              Akun yang dihapus tidak lagi memiliki akses masuk.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirm}
                disabled={deleting}
                className="px-4 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
