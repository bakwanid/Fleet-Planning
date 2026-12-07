import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, LogIn, Truck, UserPlus } from 'lucide-react';
import { api, setApiToken } from '../lib/api';
import { validateUserAccountInput } from '../lib/authValidation';
import { Watermark } from './Watermark';
import type { AppUser } from '../types/fleet';

interface LoginViewProps {
  onAuthenticated: (user: AppUser) => void;
}

type AuthMode = 'login' | 'setup';

export const LoginView: React.FC<LoginViewProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [allowInitialSetup, setAllowInitialSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [removeSeededAccounts, setRemoveSeededAccounts] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    api
      .getAuthSetupStatus()
      .then((res) => {
        if (!mounted) return;
        setAllowInitialSetup(res.allowInitialSetup);
      })
      .catch(() => {
        if (!mounted) return;
        setAllowInitialSetup(false);
      })
      .finally(() => {
        if (mounted) setCheckingSetup(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.loginStaff(email, password);
      setApiToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Gagal masuk.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateUserAccountInput(
      { name, email, password, role: 'admin' },
      { requirePassword: true }
    );
    if (validationError) {
      setError(validationError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.registerInitialAdmin({
        name,
        email,
        password,
        removeSeededAccounts,
      });
      setApiToken(res.token);
      onAuthenticated(res.user);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuat akun admin.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 gap-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Fleet Planning Harian
            </h1>
            <p className="text-xs text-slate-500">
              Sistem Alokasi Armada &amp; Muatan Logistik
            </p>
          </div>
        </div>

        {!checkingSetup && allowInitialSetup && (
          <div
            role="tablist"
            aria-label="Mode autentikasi"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'setup'}
              onClick={() => switchMode('setup')}
              className={`py-2 px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'setup'
                  ? 'bg-white text-blue-700 border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Buat Akun Sendiri
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
          >
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Email Pengguna
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                placeholder="nama@perusahaan.com"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  placeholder="Masukkan kata sandi"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Memproses...' : 'Masuk'}
            </button>

            <div className="pt-3 border-t border-slate-200 flex items-start gap-2 text-xs text-slate-500">
              <KeyRound className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              <p>
                {allowInitialSetup
                  ? 'Belum punya akun pribadi? Pilih tab "Buat Akun Sendiri" di atas untuk membuat akun Admin dan kata sandi Anda sendiri.'
                  : 'Akun dan kata sandi dikelola oleh Admin di menu Pengguna setelah masuk.'}
              </p>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSetupSubmit} className="space-y-4">
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-800">
              Buat akun Admin utama milik Anda sendiri. Setelah selesai, Anda dapat menambah, mengedit, mengganti kata sandi, atau menghapus akun lain lewat menu <strong>Pengguna</strong>.
            </div>

            <div>
              <label
                htmlFor="setup-name"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Nama Lengkap
              </label>
              <input
                id="setup-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                placeholder="Nama Anda"
              />
            </div>

            <div>
              <label
                htmlFor="setup-email"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Email
              </label>
              <input
                id="setup-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                placeholder="email@perusahaan.com"
              />
            </div>

            <div>
              <label
                htmlFor="setup-password"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Kata Sandi (minimal 6 karakter)
              </label>
              <div className="relative">
                <input
                  id="setup-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  placeholder="Buat kata sandi"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={
                    showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-confirm"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Konfirmasi Kata Sandi
              </label>
              <input
                id="setup-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                placeholder="Ulangi kata sandi"
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={removeSeededAccounts}
                onChange={(e) => setRemoveSeededAccounts(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
              />
              <span>
                Hapus akun bawaan sistem (admin/planner/viewer default) setelah akun Admin saya dibuat
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {loading ? 'Membuat Akun...' : 'Buat Akun Admin & Masuk'}
            </button>
          </form>
        )}
      </div>
      <Watermark />
    </div>
  );
};
