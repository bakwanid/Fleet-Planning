import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, LogOut, X } from 'lucide-react';
import { api, getStoredToken, setApiToken } from './lib/api';
import { validatePasswordChangeInput } from './lib/authValidation';
import { LoginView } from './components/LoginView';
import { PublicShareView } from './components/PublicShareView';
import { PlanningBoard } from './components/PlanningBoard';
import { OrdersImportView } from './components/OrdersImportView';
import { MasterDataView } from './components/MasterDataView';
import { DashboardView } from './components/DashboardView';
import { UsersView } from './components/UsersView';
import { getTodayLocalIsoDate } from './lib/fleetRules';
import type { AppUser, FleetOrder, MasterDataBundle } from './types/fleet';

type MainTab = 'planning' | 'orders' | 'master' | 'dashboard' | 'users';

export default function App() {
  const searchParams = new URLSearchParams(window.location.search);
  const shareToken = searchParams.get('share');
  const autostart = searchParams.get('autostart') === '1';

  const [user, setUser] = useState<AppUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>('planning');
  const [planDate, setPlanDate] = useState(() => getTodayLocalIsoDate());
  const [master, setMaster] = useState<MasterDataBundle | null>(null);
  const [orders, setOrders] = useState<FleetOrder[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Own password modal state
  const [ownPwdModalOpen, setOwnPwdModalOpen] = useState(false);
  const [ownCurrentPwd, setOwnCurrentPwd] = useState('');
  const [ownNewPwd, setOwnNewPwd] = useState('');
  const [ownConfirmPwd, setOwnConfirmPwd] = useState('');
  const [showOwnPwd, setShowOwnPwd] = useState(false);
  const [ownPwdSaving, setOwnPwdSaving] = useState(false);
  const [ownPwdError, setOwnPwdError] = useState<string | null>(null);
  const [ownPwdSuccess, setOwnPwdSuccess] = useState<string | null>(null);

  const loadMaster = useCallback(async () => {
    const bundle = await api.getMaster();
    setMaster(bundle);
  }, []);

  const loadOrders = useCallback(async (date: string) => {
    const list = await api.getOrders({ planDate: date });
    setOrders(list);
  }, []);

  const loadAll = useCallback(
    async (date: string) => {
      setLoadingData(true);
      setDataError(null);
      try {
        await Promise.all([loadMaster(), loadOrders(date)]);
      } catch (err: unknown) {
        setDataError(
          err instanceof Error ? err.message : 'Gagal memuat data operasional.'
        );
      } finally {
        setLoadingData(false);
      }
    },
    [loadMaster, loadOrders]
  );

  // Check existing session or autostart
  useEffect(() => {
    if (shareToken) {
      setAuthChecked(true);
      return;
    }

    const token = getStoredToken();
    if (token) {
      api
        .getMe()
        .then((res) => {
          setUser(res.user);
        })
        .catch(() => {
          setApiToken(null);
        })
        .finally(() => setAuthChecked(true));
    } else if (autostart) {
      api
        .loginStaff('planner@fleet.local', 'planner123')
        .then((res) => {
          setApiToken(res.token);
          setUser(res.user);
        })
        .catch(() => {})
        .finally(() => setAuthChecked(true));
    } else {
      setAuthChecked(true);
    }
  }, [shareToken, autostart]);

  useEffect(() => {
    if (user && !shareToken) {
      loadAll(planDate);
    }
  }, [user, planDate, shareToken, loadAll]);

  const handleOpenOwnPwdModal = () => {
    setOwnCurrentPwd('');
    setOwnNewPwd('');
    setOwnConfirmPwd('');
    setShowOwnPwd(false);
    setOwnPwdError(null);
    setOwnPwdSuccess(null);
    setOwnPwdModalOpen(true);
  };

  const handleOwnPwdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnPwdError(null);
    setOwnPwdSuccess(null);

    const err = validatePasswordChangeInput(
      {
        currentPassword: ownCurrentPwd,
        newPassword: ownNewPwd,
        confirmPassword: ownConfirmPwd,
      },
      { requireCurrentPassword: true }
    );
    if (err) {
      setOwnPwdError(err);
      return;
    }

    setOwnPwdSaving(true);
    try {
      await api.changeOwnPassword(ownCurrentPwd, ownNewPwd);
      setOwnPwdSuccess('Kata sandi Anda berhasil diperbarui.');
      setOwnCurrentPwd('');
      setOwnNewPwd('');
      setOwnConfirmPwd('');
    } catch (e: unknown) {
      setOwnPwdError(
        e instanceof Error ? e.message : 'Gagal mengubah kata sandi.'
      );
    } finally {
      setOwnPwdSaving(false);
    }
  };

  if (shareToken) {
    return <PublicShareView token={shareToken} />;
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Memeriksa sesi...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onAuthenticated={(u) => {
          setUser(u);
          setActiveTab('planning');
        }}
      />
    );
  }

  const canEdit = user.role === 'admin' || user.role === 'planner';

  const navItems: Array<{ id: MainTab; label: string }> = [
    { id: 'planning', label: 'Planning' },
    { id: 'orders', label: 'Order & Import' },
    { id: 'master', label: 'Master Data' },
    { id: 'dashboard', label: 'Dashboard' },
    ...(user.role === 'admin' ? [{ id: 'users' as MainTab, label: 'Pengguna' }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Three-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#planning"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('planning');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Fleet Planning Harian
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-blue-700 text-blue-700'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {user.name} · <span className="capitalize">{user.role}</span>
            </span>
            <button
              type="button"
              onClick={handleOpenOwnPwdModal}
              className="px-2.5 sm:px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ganti Sandi</span>
              <span className="sm:hidden">Sandi</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setApiToken(null);
                setUser(null);
                setMaster(null);
                setOrders([]);
              }}
              className="px-3 sm:px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>

        {/* Mobile navigation row */}
        <nav
          aria-label="Navigasi seluler"
          className="flex md:hidden flex-wrap items-center gap-1.5 mt-2 pt-2 border-t border-slate-100"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 bg-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 pb-12">
        {dataError && (
          <div
            role="alert"
            className="mb-5 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700 flex items-center justify-between"
          >
            <span>{dataError}</span>
            <button
              type="button"
              onClick={() => loadAll(planDate)}
              className="px-3 py-1 text-xs font-medium bg-white border border-red-300 rounded cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {loadingData && !master ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">
            Memuat data armada dan planning...
          </div>
        ) : (
          master && (
            <>
              {activeTab === 'planning' && (
                <PlanningBoard
                  master={master}
                  planDate={planDate}
                  onChangePlanDate={setPlanDate}
                  orders={orders}
                  canEdit={canEdit}
                  onRefreshOrders={() => loadOrders(planDate)}
                  onRefreshMaster={loadMaster}
                />
              )}
              {activeTab === 'orders' && (
                <OrdersImportView
                  master={master}
                  planDate={planDate}
                  orders={orders}
                  canEdit={canEdit}
                  onRefreshOrders={() => loadOrders(planDate)}
                  onRefreshMaster={loadMaster}
                  onGoToPlanning={() => setActiveTab('planning')}
                />
              )}
              {activeTab === 'master' && (
                <MasterDataView
                  master={master}
                  canEdit={canEdit}
                  onRefresh={loadMaster}
                />
              )}
              {activeTab === 'dashboard' && (
                <DashboardView master={master} defaultDate={planDate} />
              )}
              {activeTab === 'users' && user.role === 'admin' && (
                <UsersView
                  currentUser={user}
                  onCurrentUserUpdated={(updated) => setUser(updated)}
                />
              )}
            </>
          )
        )}
      </main>

      {ownPwdModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="own-pwd-title"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-3">
              <h3
                id="own-pwd-title"
                className="text-base font-semibold text-slate-900"
              >
                Ubah Kata Sandi Saya
              </h3>
              <button
                type="button"
                onClick={() => setOwnPwdModalOpen(false)}
                aria-label="Tutup"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              {user.name} (<span className="font-mono">{user.email}</span>)
            </p>

            {ownPwdError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
              >
                {ownPwdError}
              </div>
            )}

            {ownPwdSuccess && (
              <div
                role="status"
                className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800"
              >
                {ownPwdSuccess}
              </div>
            )}

            <form onSubmit={handleOwnPwdSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="own-current-pwd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Kata Sandi Saat Ini
                </label>
                <input
                  id="own-current-pwd"
                  type={showOwnPwd ? 'text' : 'password'}
                  required
                  value={ownCurrentPwd}
                  onChange={(e) => setOwnCurrentPwd(e.target.value)}
                  placeholder="Masukkan kata sandi saat ini"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="own-new-pwd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Kata Sandi Baru (min. 6 karakter)
                </label>
                <div className="relative">
                  <input
                    id="own-new-pwd"
                    type={showOwnPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={ownNewPwd}
                    onChange={(e) => setOwnNewPwd(e.target.value)}
                    placeholder="Masukkan kata sandi baru"
                    className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnPwd((prev) => !prev)}
                    aria-label={
                      showOwnPwd ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showOwnPwd ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="own-confirm-pwd"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  id="own-confirm-pwd"
                  type={showOwnPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={ownConfirmPwd}
                  onChange={(e) => setOwnConfirmPwd(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOwnPwdModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="submit"
                  disabled={ownPwdSaving}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {ownPwdSaving ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
