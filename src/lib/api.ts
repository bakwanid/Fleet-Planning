import type {
  AppUser,
  CustomerRule,
  FleetOrder,
  FleetUnit,
  ImportTemplate,
  MasterDataBundle,
  UnitType,
  UnitTypeAlias,
  UserRole,
  Vendor,
  VendorAlias,
} from '../types/fleet';
import type { DashboardSummary } from '../db/repository';

const TOKEN_STORAGE_KEY = 'fleet_auth_token';

export function getStoredToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

let activeToken: string | null = getStoredToken();

export function setApiToken(token: string | null): void {
  activeToken = token;
  setStoredToken(token);
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers || {});
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (activeToken) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const errMsg =
      (data as { error?: string } | null)?.error ||
      `Permintaan gagal (${res.status})`;
    throw new Error(errMsg);
  }
  return data as T;
}

export const api = {
  getAuthSetupStatus: () =>
    apiFetch<{ allowInitialSetup: boolean }>('/api/auth/setup-status'),
  registerInitialAdmin: (payload: {
    name: string;
    email: string;
    password: string;
    removeSeededAccounts?: boolean;
  }) =>
    apiFetch<{ user: AppUser; token: string }>('/api/auth/register-initial', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  loginStaff: (email: string, password: string) =>
    apiFetch<{ user: AppUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  getMe: () => apiFetch<{ user: AppUser }>('/api/auth/me'),
  changeOwnPassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
  listUsers: () => apiFetch<AppUser[]>('/api/users'),
  createUser: (payload: {
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }) =>
    apiFetch<AppUser>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: number,
    payload: { name: string; email: string; role: UserRole }
  ) =>
    apiFetch<AppUser>(`/api/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateUserRole: (id: number, role: UserRole) =>
    apiFetch<AppUser>(`/api/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  resetUserPassword: (id: number, newPassword: string) =>
    apiFetch<{ ok: boolean }>(`/api/users/${id}/password`, {
      method: 'PATCH',
      body: JSON.stringify({ newPassword }),
    }),
  deleteUser: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/users/${id}`, {
      method: 'DELETE',
    }),

  getMaster: () => apiFetch<MasterDataBundle>('/api/master'),
  saveVendor: (payload: Partial<Vendor> & { name: string }) =>
    apiFetch<Vendor>('/api/master/vendors', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteVendor: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/master/vendors/${id}`, {
      method: 'DELETE',
    }),
  addVendorAlias: (alias: string, vendorId: number) =>
    apiFetch<VendorAlias>('/api/master/vendor-aliases', {
      method: 'POST',
      body: JSON.stringify({ alias, vendorId }),
    }),
  deleteVendorAlias: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/master/vendor-aliases/${id}`, {
      method: 'DELETE',
    }),
  saveUnitType: (payload: Partial<UnitType> & { code: string }) =>
    apiFetch<UnitType>('/api/master/unit-types', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteUnitType: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/master/unit-types/${id}`, {
      method: 'DELETE',
    }),
  addUnitTypeAlias: (alias: string, unitTypeCode: string) =>
    apiFetch<UnitTypeAlias>('/api/master/unit-type-aliases', {
      method: 'POST',
      body: JSON.stringify({ alias, unitTypeCode }),
    }),
  deleteUnitTypeAlias: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/master/unit-type-aliases/${id}`, {
      method: 'DELETE',
    }),
  saveUnit: (payload: Partial<FleetUnit> & { nopol: string; vendorId: number; unitType: string }) =>
    apiFetch<FleetUnit>('/api/master/units', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteUnit: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/master/units/${id}`, {
      method: 'DELETE',
    }),
  saveCustomer: (payload: Partial<CustomerRule> & { name: string }) =>
    apiFetch<CustomerRule>('/api/master/customers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteCustomer: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/master/customers/${id}`, {
      method: 'DELETE',
    }),
  saveImportTemplate: (
    customerName: string,
    sheetName: string,
    columnMap: Record<string, string>
  ) =>
    apiFetch<ImportTemplate>('/api/master/import-templates', {
      method: 'POST',
      body: JSON.stringify({ customerName, sheetName, columnMap }),
    }),
  importMasterBulk: (payload: {
    unitTypes?: unknown[];
    vendors?: unknown[];
    units?: unknown[];
    customers?: unknown[];
  }) =>
    apiFetch<{
      unitTypesSaved: number;
      vendorsSaved: number;
      unitsSaved: number;
      customersSaved: number;
    }>('/api/master/import-bulk', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOrders: (params: { planDate?: string; startDate?: string; endDate?: string }) => {
    const qs = new URLSearchParams();
    if (params.planDate) qs.set('planDate', params.planDate);
    if (params.startDate) qs.set('startDate', params.startDate);
    if (params.endDate) qs.set('endDate', params.endDate);
    return apiFetch<FleetOrder[]>(`/api/orders?${qs.toString()}`);
  },
  getDuplicateKeys: () => apiFetch<{ keys: string[] }>('/api/orders/duplicate-keys'),
  createOrder: (payload: Partial<FleetOrder>) =>
    apiFetch<FleetOrder>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importOrders: (rows: Partial<FleetOrder>[]) =>
    apiFetch<{ insertedCount: number; skippedDuplicates: number }>(
      '/api/orders/import',
      {
        method: 'POST',
        body: JSON.stringify({ rows }),
      }
    ),
  allocateOrder: (
    orderId: number,
    payload: {
      planDate: string;
      deliveryDate?: string;
      unitId: number;
      rit: number;
      actualUnit?: string;
      status?: string;
      consoleGroup?: string;
      remarks?: string;
      driverName?: string;
      driverPhone?: string;
      minKoliOverrideReason?: string;
    }
  ) =>
    apiFetch<FleetOrder>(`/api/orders/${orderId}/allocate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  unallocateOrder: (orderId: number) =>
    apiFetch<FleetOrder>(`/api/orders/${orderId}/unallocate`, {
      method: 'POST',
    }),
  updateOrder: (orderId: number, patch: Partial<FleetOrder>) =>
    apiFetch<FleetOrder>(`/api/orders/${orderId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteOrder: (orderId: number) =>
    apiFetch<{ ok: boolean }>(`/api/orders/${orderId}`, {
      method: 'DELETE',
    }),
  copyPlan: (sourceDate: string, targetDate: string) =>
    apiFetch<{ copiedCount: number }>('/api/planning/copy', {
      method: 'POST',
      body: JSON.stringify({ sourceDate, targetDate }),
    }),
  createShareLink: (planDate: string) =>
    apiFetch<{ token: string; planDate: string }>('/api/share', {
      method: 'POST',
      body: JSON.stringify({ planDate }),
    }),
  getPublicShare: (token: string) =>
    apiFetch<{ planDate: string; orders: FleetOrder[] }>(`/api/share/${token}`),
  getDashboard: (filters: {
    startDate?: string;
    endDate?: string;
    month?: string;
    project?: string;
    vendor?: string;
    unitType?: string;
    status?: string;
  }) => {
    const qs = new URLSearchParams();
    if (filters.startDate) qs.set('startDate', filters.startDate);
    if (filters.endDate) qs.set('endDate', filters.endDate);
    if (filters.month) qs.set('month', filters.month);
    if (filters.project) qs.set('project', filters.project);
    if (filters.vendor) qs.set('vendor', filters.vendor);
    if (filters.unitType) qs.set('unitType', filters.unitType);
    if (filters.status) qs.set('status', filters.status);
    return apiFetch<DashboardSummary>(`/api/dashboard?${qs.toString()}`);
  },
};
