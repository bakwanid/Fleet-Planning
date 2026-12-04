import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  MessageCircle,
  Download,
  Upload,
  FileSpreadsheet,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../lib/api';
import { downloadMasterDataTemplate } from '../lib/exportUtils';
import { buildWhatsAppUrl, normalizeNopol } from '../lib/fleetRules';
import {
  parseMasterTemplateWorkbook,
  type ParsedMasterTemplateResult,
} from '../lib/masterTemplate';
import type {
  CustomerRule,
  FleetUnit,
  MasterDataBundle,
  Vendor,
} from '../types/fleet';

interface MasterDataViewProps {
  master: MasterDataBundle;
  canEdit: boolean;
  onRefresh: () => Promise<void>;
}

type MasterSubTab = 'vendors' | 'units' | 'unitTypes' | 'customers';

type DeleteTarget = {
  kind: 'unit' | 'vendor' | 'unitType' | 'customer';
  id: number;
  label: string;
  warning: string;
};

export const MasterDataView: React.FC<MasterDataViewProps> = ({
  master,
  canEdit,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<MasterSubTab>('units');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Template Excel import state
  const [parsedTemplate, setParsedTemplate] =
    useState<ParsedMasterTemplateResult | null>(null);
  const [templateFileName, setTemplateFileName] = useState('');
  const [templatePreviewTab, setTemplatePreviewTab] = useState<
    'units' | 'vendors' | 'unitTypes' | 'customers' | 'problems'
  >('units');
  const [importingTemplate, setImportingTemplate] = useState(false);

  // Vendor form state
  const [editingVendorId, setEditingVendorId] = useState<number | undefined>();
  const [vendorName, setVendorName] = useState('');
  const [vendorType, setVendorType] = useState<'Kontrak' | 'On-call'>('On-call');
  const [vendorActive, setVendorActive] = useState(true);
  const [vendorNotes, setVendorNotes] = useState('');

  // Vendor alias form state
  const [aliasText, setAliasText] = useState('');
  const [aliasVendorId, setAliasVendorId] = useState<number>(
    master.vendors[0]?.id || 0
  );

  // Unit form state
  const [unitSearch, setUnitSearch] = useState('');
  const [unitVendorFilter, setUnitVendorFilter] = useState('');
  const [editingUnitId, setEditingUnitId] = useState<number | undefined>();
  const [unitNopol, setUnitNopol] = useState('');
  const [unitDriver, setUnitDriver] = useState('');
  const [unitDriverPhone, setUnitDriverPhone] = useState('');
  const [unitVendorId, setUnitVendorId] = useState<number>(
    master.vendors[0]?.id || 0
  );
  const [unitType, setUnitType] = useState('CDE');
  const [unitStatus, setUnitStatus] = useState<'aktif' | 'maintenance'>('aktif');
  const [unitMinKoli, setUnitMinKoli] = useState('');
  const [unitAllowGm, setUnitAllowGm] = useState(false);
  const [unitIsOnCall, setUnitIsOnCall] = useState(false);
  const [unitNotes, setUnitNotes] = useState('');

  // Unit type & alias form
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeDesc, setNewTypeDesc] = useState('');
  const [newTypeMin, setNewTypeMin] = useState('');
  const [typeAliasText, setTypeAliasText] = useState('');
  const [typeAliasTarget, setTypeAliasTarget] = useState(
    master.unitTypes[0]?.code || 'E-LT'
  );

  // Customer form
  const [editingCustId, setEditingCustId] = useState<number | undefined>();
  const [custName, setCustName] = useState('');
  const [custPickup, setCustPickup] = useState('');
  const [custRoutes, setCustRoutes] = useState('');
  const [custAllowed, setCustAllowed] = useState('');
  const [custForbidden, setCustForbidden] = useState('');
  const [custPriorityVendor, setCustPriorityVendor] = useState('');
  const [custLoadingTime, setCustLoadingTime] = useState('Jam 08:00');
  const [custNotes, setCustNotes] = useState('');

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.saveVendor({
        id: editingVendorId,
        name: vendorName,
        type: vendorType,
        isActive: vendorActive,
        notes: vendorNotes,
      });
      setEditingVendorId(undefined);
      setVendorName('');
      setVendorNotes('');
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const startEditVendor = (v: Vendor) => {
    setEditingVendorId(v.id);
    setVendorName(v.name);
    setVendorType(v.type);
    setVendorActive(v.isActive);
    setVendorNotes(v.notes);
  };

  const handleAddVendorAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aliasText.trim() || !aliasVendorId) return;
    setError(null);
    setSaving(true);
    try {
      await api.addVendorAlias(aliasText, aliasVendorId);
      setAliasText('');
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.saveUnit({
        id: editingUnitId,
        nopol: normalizeNopol(unitNopol),
        driverName: unitDriver,
        driverPhone: unitDriverPhone.trim(),
        vendorId: Number(unitVendorId),
        unitType,
        status: unitStatus,
        minKoli: unitMinKoli !== '' ? Number(unitMinKoli) : null,
        allowAsGm: unitAllowGm,
        isOnCall: unitIsOnCall,
        notes: unitNotes,
      });
      setEditingUnitId(undefined);
      setUnitNopol('');
      setUnitDriver('');
      setUnitDriverPhone('');
      setUnitMinKoli('');
      setUnitAllowGm(false);
      setUnitIsOnCall(false);
      setUnitNotes('');
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const startEditUnit = (u: FleetUnit) => {
    setEditingUnitId(u.id);
    setUnitNopol(u.nopol);
    setUnitDriver(u.driverName);
    setUnitDriverPhone(u.driverPhone || '');
    setUnitVendorId(u.vendorId);
    setUnitType(u.unitType);
    setUnitStatus(u.status);
    setUnitMinKoli(u.minKoli !== null && u.minKoli !== undefined ? String(u.minKoli) : '');
    setUnitAllowGm(u.allowAsGm);
    setUnitIsOnCall(u.isOnCall);
    setUnitNotes(u.notes);
  };

  const handleSaveUnitType = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.saveUnitType({
        code: newTypeCode,
        description: newTypeDesc,
        defaultMinKoli: newTypeMin !== '' ? Number(newTypeMin) : null,
      });
      setNewTypeCode('');
      setNewTypeDesc('');
      setNewTypeMin('');
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddTypeAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!typeAliasText.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await api.addUnitTypeAlias(typeAliasText, typeAliasTarget);
      setTypeAliasText('');
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    const parseCsv = (val: string) =>
      val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
    try {
      await api.saveCustomer({
        id: editingCustId,
        name: custName,
        defaultPickup: custPickup,
        routes: parseCsv(custRoutes),
        allowedUnitTypes: parseCsv(custAllowed).map((s) => s.toUpperCase()),
        forbiddenUnitTypes: parseCsv(custForbidden).map((s) => s.toUpperCase()),
        priorityVendor: custPriorityVendor,
        defaultLoadingTime: custLoadingTime,
        notes: custNotes,
      });
      setEditingCustId(undefined);
      setCustName('');
      setCustPickup('');
      setCustRoutes('');
      setCustAllowed('');
      setCustForbidden('');
      setCustPriorityVendor('');
      setCustLoadingTime('Jam 08:00');
      setCustNotes('');
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const startEditCustomer = (c: CustomerRule) => {
    setEditingCustId(c.id);
    setCustName(c.name);
    setCustPickup(c.defaultPickup);
    setCustRoutes(c.routes.join(', '));
    setCustAllowed(c.allowedUnitTypes.join(', '));
    setCustForbidden(c.forbiddenUnitTypes.join(', '));
    setCustPriorityVendor(c.priorityVendor);
    setCustLoadingTime(c.defaultLoadingTime);
    setCustNotes(c.notes);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setError(null);
    setDeleting(true);
    try {
      if (deleteTarget.kind === 'unit') {
        await api.deleteUnit(deleteTarget.id);
        if (editingUnitId === deleteTarget.id) {
          setEditingUnitId(undefined);
          setUnitNopol('');
          setUnitDriver('');
          setUnitDriverPhone('');
          setUnitMinKoli('');
          setUnitNotes('');
        }
      } else if (deleteTarget.kind === 'vendor') {
        await api.deleteVendor(deleteTarget.id);
        if (editingVendorId === deleteTarget.id) {
          setEditingVendorId(undefined);
          setVendorName('');
          setVendorNotes('');
        }
      } else if (deleteTarget.kind === 'unitType') {
        await api.deleteUnitType(deleteTarget.id);
      } else if (deleteTarget.kind === 'customer') {
        await api.deleteCustomer(deleteTarget.id);
        if (editingCustId === deleteTarget.id) {
          setEditingCustId(undefined);
          setCustName('');
          setCustPickup('');
          setCustRoutes('');
          setCustAllowed('');
          setCustForbidden('');
          setCustPriorityVendor('');
          setCustLoadingTime('Jam 08:00');
          setCustNotes('');
        }
      }
      setDeleteTarget(null);
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleUploadMasterTemplate = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const sheets = wb.SheetNames.map((name) => ({
        name,
        rows: XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], {
          defval: '',
        }),
      }));
      const parsed = parseMasterTemplateWorkbook(sheets, master);
      const totalValid =
        parsed.vendors.length +
        parsed.unitTypes.length +
        parsed.units.length +
        parsed.customers.length;
      if (totalValid === 0 && parsed.problemRows.length === 0) {
        setError(
          'File Excel tidak memiliki sheet atau kolom Master Data yang dikenali. Gunakan "Unduh Template (.xlsx)" sebagai acuan.'
        );
        return;
      }
      setParsedTemplate(parsed);
      setTemplateFileName(file.name);
      if (parsed.units.length > 0) setTemplatePreviewTab('units');
      else if (parsed.vendors.length > 0) setTemplatePreviewTab('vendors');
      else if (parsed.customers.length > 0) setTemplatePreviewTab('customers');
      else if (parsed.unitTypes.length > 0) setTemplatePreviewTab('unitTypes');
      else setTemplatePreviewTab('problems');
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca file template Excel.'
      );
    }
  };

  const handleApplyMasterTemplate = async () => {
    if (!parsedTemplate) return;
    setError(null);
    setNotice(null);
    setImportingTemplate(true);
    try {
      const res = await api.importMasterBulk({
        unitTypes: parsedTemplate.unitTypes,
        vendors: parsedTemplate.vendors,
        units: parsedTemplate.units,
        customers: parsedTemplate.customers,
      });
      setParsedTemplate(null);
      setTemplateFileName('');
      setNotice(
        `Template berhasil diterapkan: ${res.unitTypesSaved} tipe unit, ${res.vendorsSaved} vendor, ${res.unitsSaved} unit armada, ${res.customersSaved} aturan customer.`
      );
      await onRefresh();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setImportingTemplate(false);
    }
  };

  const filteredUnits = master.units.filter((u) => {
    if (unitVendorFilter && String(u.vendorId) !== unitVendorFilter) return false;
    if (unitSearch.trim()) {
      const q = unitSearch.trim().toUpperCase();
      return (
        u.nopol.includes(q) ||
        u.driverName.toUpperCase().includes(q) ||
        u.unitType.toUpperCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Master Data Armada &amp; Aturan
          </h2>
          <p className="text-sm text-slate-500">
            Semua data vendor, unit armada, alias normalisasi, dan aturan customer dapat diubah langsung melalui antarmuka ini.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              ['units', `Unit Armada (${master.units.length})`],
              ['vendors', `Vendor & Alias (${master.vendors.length})`],
              ['unitTypes', `Tipe Unit & Alias (${master.unitTypes.length})`],
              ['customers', `Customer (${master.customers.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSubTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === key
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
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
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Template Excel Master Data Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FileSpreadsheet className="w-4 h-4 text-blue-700 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Template Excel Master Data Armada &amp; Aturan
              </h3>
              <p className="text-xs text-slate-500">
                Unduh template 4 sheet (Tipe Unit, Vendor, Unit Armada, Aturan Customer), ekspor data saat ini untuk diedit, atau impor massal dari template.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => downloadMasterDataTemplate('blank')}
              className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh Template (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => downloadMasterDataTemplate('current', master)}
              className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export Data ke Template
            </button>
            {canEdit && (
              <label className="px-3 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                Import Template Excel
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  aria-label="Import Template Excel Master Data"
                  onChange={handleUploadMasterTemplate}
                  className="hidden"
                />
              </label>
            )}
          </div>
        </div>

        {parsedTemplate && (
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Preview Template: {templateFileName}
                </p>
                <p className="text-xs text-slate-500">
                  Data yang cocok (kode tipe, nama vendor, nopol, atau project) akan diperbarui otomatis; data baru akan ditambahkan.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setParsedTemplate(null);
                    setTemplateFileName('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={
                    importingTemplate ||
                    parsedTemplate.vendors.length +
                      parsedTemplate.unitTypes.length +
                      parsedTemplate.units.length +
                      parsedTemplate.customers.length ===
                      0
                  }
                  onClick={handleApplyMasterTemplate}
                  className="px-3.5 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-md cursor-pointer"
                >
                  {importingTemplate ? 'Menyimpan...' : 'Terapkan ke Master Data'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['units', `Unit Armada (${parsedTemplate.units.length})`],
                  ['vendors', `Vendor (${parsedTemplate.vendors.length})`],
                  ['unitTypes', `Tipe Unit (${parsedTemplate.unitTypes.length})`],
                  ['customers', `Aturan Customer (${parsedTemplate.customers.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTemplatePreviewTab(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    templatePreviewTab === key
                      ? 'bg-blue-50 text-blue-800 border border-blue-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
              {parsedTemplate.problemRows.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTemplatePreviewTab('problems')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md inline-flex items-center gap-1 cursor-pointer ${
                    templatePreviewTab === 'problems'
                      ? 'bg-red-50 text-red-800 border border-red-200'
                      : 'text-red-700 hover:bg-red-50'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Bermasalah ({parsedTemplate.problemRows.length})
                </button>
              )}
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-md max-h-60">
              {templatePreviewTab === 'units' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Nopol</th>
                      <th className="py-2 px-3">Vendor</th>
                      <th className="py-2 px-3">Tipe</th>
                      <th className="py-2 px-3">Driver</th>
                      <th className="py-2 px-3">No. HP / WA</th>
                      <th className="py-2 px-3 text-right">Min Koli</th>
                      <th className="py-2 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {parsedTemplate.units.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-4 px-3 text-center text-slate-500">
                          Tidak ada baris Unit Armada pada file ini.
                        </td>
                      </tr>
                    ) : (
                      parsedTemplate.units.map((u) => (
                        <tr key={`${u.rowIndex}-${u.nopol}`}>
                          <td className="py-1.5 px-3 font-mono text-slate-400">#{u.rowIndex}</td>
                          <td className="py-1.5 px-3 font-mono font-semibold">{u.nopol}</td>
                          <td className="py-1.5 px-3">{u.vendorName}</td>
                          <td className="py-1.5 px-3">
                            {u.unitType}
                            {u.allowAsGm ? ' / GM' : ''}
                          </td>
                          <td className="py-1.5 px-3">{u.driverName || '-'}</td>
                          <td className="py-1.5 px-3 font-mono">{u.driverPhone || '-'}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{u.minKoli ?? '-'}</td>
                          <td className="py-1.5 px-3">{u.status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {templatePreviewTab === 'vendors' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Vendor</th>
                      <th className="py-2 px-3">Tipe</th>
                      <th className="py-2 px-3">Aktif</th>
                      <th className="py-2 px-3">Alias</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {parsedTemplate.vendors.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                          Tidak ada baris Vendor pada file ini.
                        </td>
                      </tr>
                    ) : (
                      parsedTemplate.vendors.map((v) => (
                        <tr key={`${v.rowIndex}-${v.name}`}>
                          <td className="py-1.5 px-3 font-mono text-slate-400">#{v.rowIndex}</td>
                          <td className="py-1.5 px-3 font-semibold">{v.name}</td>
                          <td className="py-1.5 px-3">{v.type}</td>
                          <td className="py-1.5 px-3">{v.isActive ? 'Aktif' : 'Nonaktif'}</td>
                          <td className="py-1.5 px-3 font-mono">{v.aliases.join(', ') || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {templatePreviewTab === 'unitTypes' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Kode</th>
                      <th className="py-2 px-3">Keterangan</th>
                      <th className="py-2 px-3 text-right">Default Min Koli</th>
                      <th className="py-2 px-3">Alias</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {parsedTemplate.unitTypes.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                          Tidak ada baris Tipe Unit pada file ini.
                        </td>
                      </tr>
                    ) : (
                      parsedTemplate.unitTypes.map((t) => (
                        <tr key={`${t.rowIndex}-${t.code}`}>
                          <td className="py-1.5 px-3 font-mono text-slate-400">#{t.rowIndex}</td>
                          <td className="py-1.5 px-3 font-mono font-semibold">{t.code}</td>
                          <td className="py-1.5 px-3">{t.description || '-'}</td>
                          <td className="py-1.5 px-3 text-right font-mono">{t.defaultMinKoli ?? '-'}</td>
                          <td className="py-1.5 px-3 font-mono">{t.aliases.join(', ') || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {templatePreviewTab === 'customers' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Project</th>
                      <th className="py-2 px-3">Pickup Default</th>
                      <th className="py-2 px-3">Diizinkan</th>
                      <th className="py-2 px-3">Dilarang</th>
                      <th className="py-2 px-3">Vendor Prioritas</th>
                      <th className="py-2 px-3">Jam Muat</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {parsedTemplate.customers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-4 px-3 text-center text-slate-500">
                          Tidak ada baris Aturan Customer pada file ini.
                        </td>
                      </tr>
                    ) : (
                      parsedTemplate.customers.map((c) => (
                        <tr key={`${c.rowIndex}-${c.name}`}>
                          <td className="py-1.5 px-3 font-mono text-slate-400">#{c.rowIndex}</td>
                          <td className="py-1.5 px-3 font-semibold">{c.name}</td>
                          <td className="py-1.5 px-3">{c.defaultPickup || '-'}</td>
                          <td className="py-1.5 px-3">{c.allowedUnitTypes.join(', ') || 'Semua'}</td>
                          <td className="py-1.5 px-3 text-red-700">{c.forbiddenUnitTypes.join(', ') || '-'}</td>
                          <td className="py-1.5 px-3">{c.priorityVendor || '-'}</td>
                          <td className="py-1.5 px-3">{c.defaultLoadingTime || '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {templatePreviewTab === 'problems' && (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-red-50 border-b border-red-200 text-red-800">
                      <th className="py-2 px-3">Sheet</th>
                      <th className="py-2 px-3">Baris</th>
                      <th className="py-2 px-3">Identitas</th>
                      <th className="py-2 px-3">Keterangan Masalah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {parsedTemplate.problemRows.map((p, idx) => (
                      <tr key={`${p.sheetName}-${p.rowIndex}-${idx}`}>
                        <td className="py-1.5 px-3 font-medium">{p.sheetName}</td>
                        <td className="py-1.5 px-3 font-mono">#{p.rowIndex}</td>
                        <td className="py-1.5 px-3 font-mono">{p.identifier}</td>
                        <td className="py-1.5 px-3 text-red-700">{p.issues.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </div>

      {subTab === 'units' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {canEdit && (
            <form
              onSubmit={handleSaveUnit}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingUnitId ? 'Edit Unit Armada' : 'Tambah Unit Baru'}
                </h3>
                {editingUnitId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUnitId(undefined);
                      setUnitNopol('');
                      setUnitDriver('');
                      setUnitDriverPhone('');
                      setUnitMinKoli('');
                      setUnitNotes('');
                    }}
                    className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Batal
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nopol (otomatis huruf besar tanpa spasi)
                </label>
                <input
                  required
                  value={unitNopol}
                  onChange={(e) => setUnitNopol(e.target.value)}
                  placeholder="B9734TXS"
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Vendor
                  </label>
                  <select
                    value={unitVendorId}
                    onChange={(e) => setUnitVendorId(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {master.vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tipe Unit
                  </label>
                  <select
                    value={unitType}
                    onChange={(e) => setUnitType(e.target.value)}
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {master.unitTypes.map((t) => (
                      <option key={t.id} value={t.code}>
                        {t.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Driver
                  </label>
                  <input
                    value={unitDriver}
                    onChange={(e) => setUnitDriver(e.target.value)}
                    placeholder="Nama driver"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label
                    htmlFor="master-unit-driver-phone"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    No. HP / WA Driver
                  </label>
                  <input
                    id="master-unit-driver-phone"
                    type="tel"
                    value={unitDriverPhone}
                    onChange={(e) => setUnitDriverPhone(e.target.value)}
                    placeholder="081234567890"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Minimum Koli (kosong = bebas)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={unitMinKoli}
                    onChange={(e) => setUnitMinKoli(e.target.value)}
                    placeholder="Contoh: 50"
                    className="w-full px-3 py-2 text-sm tabular-nums border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Status Unit
                  </label>
                  <select
                    value={unitStatus}
                    onChange={(e) =>
                      setUnitStatus(e.target.value as 'aktif' | 'maintenance')
                    }
                    className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="maintenance">Maintenance</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unitAllowGm}
                    onChange={(e) => setUnitAllowGm(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Boleh dialokasikan sebagai tipe GM (misal Primex)
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={unitIsOnCall}
                    onChange={(e) => setUnitIsOnCall(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Unit On-call
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan
                </label>
                <input
                  value={unitNotes}
                  onChange={(e) => setUnitNotes(e.target.value)}
                  placeholder="Catatan tambahan unit"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
              >
                {saving
                  ? 'Menyimpan...'
                  : editingUnitId
                    ? 'Simpan Perubahan Unit'
                    : 'Tambah Unit'}
              </button>
            </form>
          )}

          <div
            className={`${canEdit ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-lg overflow-hidden`}
          >
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={unitSearch}
                onChange={(e) => setUnitSearch(e.target.value)}
                placeholder="Cari nopol, driver, atau tipe..."
                className="flex-1 min-w-[200px] px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
              <select
                aria-label="Filter vendor unit"
                value={unitVendorFilter}
                onChange={(e) => setUnitVendorFilter(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Semua Vendor</option>
                {master.vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-3">Nopol</th>
                    <th className="py-2.5 px-3">Vendor</th>
                    <th className="py-2.5 px-3">Tipe</th>
                    <th className="py-2.5 px-3">Driver</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Min Koli</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Catatan</th>
                    {canEdit && <th className="py-2.5 px-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredUnits.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {u.nopol}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {u.vendorName}{' '}
                        <span className="text-slate-400">
                          · {u.isOnCall || u.vendorType === 'On-call' ? 'On-call' : 'Kontrak'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {u.unitType}
                        {u.allowAsGm && (
                          <span className="text-blue-700 ml-1">/ GM</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-800">
                          {u.driverName || '-'}
                        </div>
                        {u.driverPhone && (() => {
                          const waUrl = buildWhatsAppUrl(u.driverPhone);
                          return waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`WhatsApp driver ${u.driverName || u.nopol}`}
                              className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 hover:text-emerald-900 hover:underline mt-0.5"
                            >
                              <MessageCircle className="w-3 h-3 shrink-0" />
                              {u.driverPhone}
                            </a>
                          ) : (
                            <span className="text-[11px] font-mono text-slate-500">
                              {u.driverPhone}
                            </span>
                          );
                        })()}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {u.minKoli ?? '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={
                            u.status === 'aktif'
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700 font-medium'
                          }
                        >
                          {u.status === 'aktif' ? 'Aktif' : 'Maintenance'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-[140px]">
                        {u.notes || '-'}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => startEditUnit(u)}
                              aria-label={`Edit unit ${u.nopol}`}
                              className="text-blue-700 hover:text-blue-900 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'unit',
                                  id: u.id,
                                  label: `Unit ${u.nopol}`,
                                  warning:
                                    'Unit ini akan dihapus dari master armada. Data order historis tetap tersimpan.',
                                })
                              }
                              aria-label={`Hapus unit ${u.nopol}`}
                              className="text-red-600 hover:text-red-800 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {subTab === 'vendors' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Daftar Vendor Kontrak &amp; On-call
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 font-medium">
                    <th className="py-2.5 px-4">Nama Vendor</th>
                    <th className="py-2.5 px-4">Tipe</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Catatan</th>
                    {canEdit && <th className="py-2.5 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {master.vendors.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">
                        {v.name}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{v.type}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={
                            v.isActive
                              ? 'text-emerald-700 text-xs font-medium'
                              : 'text-slate-400 text-xs'
                          }
                        >
                          {v.isActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {v.notes || '-'}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => startEditVendor(v)}
                              aria-label={`Edit vendor ${v.name}`}
                              className="text-xs text-blue-700 hover:text-blue-900 font-medium cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const unitCount = master.units.filter(
                                  (u) => u.vendorId === v.id
                                ).length;
                                const aliasCount = master.vendorAliases.filter(
                                  (a) => a.vendorId === v.id
                                ).length;
                                const impact =
                                  unitCount > 0 || aliasCount > 0
                                    ? ` Menghapus vendor ini juga akan menghapus ${unitCount} unit armada dan ${aliasCount} alias terkait.`
                                    : '';
                                setDeleteTarget({
                                  kind: 'vendor',
                                  id: v.id,
                                  label: `Vendor ${v.name}`,
                                  warning: `Data vendor akan dihapus permanen.${impact}`,
                                });
                              }}
                              aria-label={`Hapus vendor ${v.name}`}
                              className="text-xs text-red-600 hover:text-red-800 font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            {canEdit && (
              <form
                onSubmit={handleSaveVendor}
                className="bg-white border border-slate-200 rounded-lg p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {editingVendorId ? 'Edit Vendor' : 'Tambah Vendor Baru'}
                  </h3>
                  {editingVendorId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingVendorId(undefined);
                        setVendorName('');
                        setVendorNotes('');
                      }}
                      className="text-xs text-slate-500 cursor-pointer"
                    >
                      Batal
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Nama Vendor
                    </label>
                    <input
                      required
                      value={vendorName}
                      onChange={(e) => setVendorName(e.target.value)}
                      placeholder="Contoh: Karya Logistics"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Tipe
                    </label>
                    <select
                      value={vendorType}
                      onChange={(e) =>
                        setVendorType(e.target.value as 'Kontrak' | 'On-call')
                      }
                      className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white"
                    >
                      <option value="Kontrak">Kontrak</option>
                      <option value="On-call">On-call</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Catatan
                  </label>
                  <input
                    value={vendorNotes}
                    onChange={(e) => setVendorNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vendorActive}
                    onChange={(e) => setVendorActive(e.target.checked)}
                  />
                  Vendor aktif
                </label>
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-md cursor-pointer"
                >
                  {editingVendorId ? 'Simpan Vendor' : 'Tambah Vendor'}
                </button>
              </form>
            )}

            <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Tabel Alias Vendor
                </h3>
                <p className="text-xs text-slate-500">
                  Normalisasi nama vendor dari file Excel (contoh: AB &amp; AB CARGO menjadi AB Cargo).
                </p>
              </div>

              {canEdit && (
                <form onSubmit={handleAddVendorAlias} className="flex gap-2">
                  <input
                    required
                    value={aliasText}
                    onChange={(e) => setAliasText(e.target.value)}
                    placeholder="Alias di Excel"
                    className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                  <select
                    value={aliasVendorId}
                    onChange={(e) => setAliasVendorId(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {master.vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    aria-label="Tambah alias vendor"
                    className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tambah
                  </button>
                </form>
              )}

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                {master.vendorAliases.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between px-3 py-2 text-xs"
                  >
                    <span>
                      <span className="font-mono font-semibold text-slate-900">
                        {a.alias}
                      </span>{' '}
                      <span className="text-slate-400">-&gt;</span>{' '}
                      <span className="text-slate-700 font-medium">
                        {a.vendorName}
                      </span>
                    </span>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteVendorAlias(a.id);
                          await onRefresh();
                        }}
                        aria-label={`Hapus alias ${a.alias}`}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'unitTypes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Tipe Unit Standar
            </h3>
            {canEdit && (
              <form onSubmit={handleSaveUnitType} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  required
                  value={newTypeCode}
                  onChange={(e) => setNewTypeCode(e.target.value)}
                  placeholder="Kode (misal FUSO)"
                  className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
                <input
                  value={newTypeDesc}
                  onChange={(e) => setNewTypeDesc(e.target.value)}
                  placeholder="Keterangan"
                  className="sm:col-span-2 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-blue-700 text-white text-xs font-medium rounded-md cursor-pointer"
                >
                  Simpan Tipe
                </button>
              </form>
            )}
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-2 px-3">Kode</th>
                  <th className="py-2 px-3">Keterangan</th>
                  <th className="py-2 px-3 text-right">Default Min Koli</th>
                  {canEdit && <th className="py-2 px-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {master.unitTypes.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2 px-3 font-mono font-semibold">{t.code}</td>
                    <td className="py-2 px-3 text-slate-600">{t.description || '-'}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {t.defaultMinKoli ?? '-'}
                    </td>
                    {canEdit && (
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            const usedCount = master.units.filter(
                              (u) => u.unitType === t.code
                            ).length;
                            setDeleteTarget({
                              kind: 'unitType',
                              id: t.id,
                              label: `Tipe Unit ${t.code}`,
                              warning:
                                usedCount > 0
                                  ? `Masih ada ${usedCount} unit armada dengan tipe ${t.code}. Alias tipe unit ini juga akan ikut dihapus.`
                                  : 'Tipe unit standar beserta alias terkait akan dihapus dari master data.',
                            });
                          }}
                          aria-label={`Hapus tipe unit ${t.code}`}
                          className="text-xs text-red-600 hover:text-red-800 font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Alias Tipe Unit (Normalisasi Excel)
              </h3>
              <p className="text-xs text-slate-500">
                eLT/ELT, eBV/EBV, CDE BAK otomatis dinormalisasi ke tipe standar.
              </p>
            </div>
            {canEdit && (
              <form onSubmit={handleAddTypeAlias} className="flex gap-2">
                <input
                  required
                  value={typeAliasText}
                  onChange={(e) => setTypeAliasText(e.target.value)}
                  placeholder="Alias (misal eLT)"
                  className="flex-1 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
                <select
                  value={typeAliasTarget}
                  onChange={(e) => setTypeAliasTarget(e.target.value)}
                  className="px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {master.unitTypes.map((t) => (
                    <option key={t.id} value={t.code}>
                      {t.code}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-slate-900 text-white text-xs font-medium rounded-md cursor-pointer"
                >
                  Tambah
                </button>
              </form>
            )}
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {master.unitTypeAliases.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between px-3 py-2 text-xs"
                >
                  <span>
                    <span className="font-mono font-semibold">{a.alias}</span>{' '}
                    <span className="text-slate-400">-&gt;</span>{' '}
                    <span className="font-medium text-slate-800">{a.unitTypeCode}</span>
                  </span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteUnitTypeAlias(a.id);
                        await onRefresh();
                      }}
                      aria-label={`Hapus alias tipe ${a.alias}`}
                      className="text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'customers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {canEdit && (
            <form
              onSubmit={handleSaveCustomer}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingCustId ? 'Edit Aturan Customer' : 'Tambah Customer / Project'}
                </h3>
                {editingCustId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustId(undefined);
                      setCustName('');
                    }}
                    className="text-xs text-slate-500 cursor-pointer"
                  >
                    Batal
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Project
                  </label>
                  <input
                    required
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="NIKE"
                    className="w-full px-3 py-1.5 text-sm uppercase border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pickup Default
                  </label>
                  <input
                    value={custPickup}
                    onChange={(e) => setCustPickup(e.target.value)}
                    placeholder="F14 / CELLA"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Daftar Rute / Tujuan (pisah koma)
                </label>
                <input
                  value={custRoutes}
                  onChange={(e) => setCustRoutes(e.target.value)}
                  placeholder="Jakarta, Tangerang, Bandung"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit Diizinkan (pisah koma)
                  </label>
                  <input
                    value={custAllowed}
                    onChange={(e) => setCustAllowed(e.target.value)}
                    placeholder="CDE, E-LT, WB"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Unit Dilarang (pisah koma)
                  </label>
                  <input
                    value={custForbidden}
                    onChange={(e) => setCustForbidden(e.target.value)}
                    placeholder="WB, GM"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Vendor Prioritas
                  </label>
                  <input
                    value={custPriorityVendor}
                    onChange={(e) => setCustPriorityVendor(e.target.value)}
                    placeholder="Aulia / Primex"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Jam Muat Default
                  </label>
                  <input
                    value={custLoadingTime}
                    onChange={(e) => setCustLoadingTime(e.target.value)}
                    placeholder="Jam 08:00"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan Aturan
                </label>
                <input
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2 px-4 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-md cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {editingCustId ? 'Simpan Customer' : 'Tambah Customer'}
              </button>
            </form>
          )}

          <div
            className={`${canEdit ? 'lg:col-span-8' : 'lg:col-span-12'} bg-white border border-slate-200 rounded-lg overflow-hidden`}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-3">Project</th>
                    <th className="py-2.5 px-3">Pickup</th>
                    <th className="py-2.5 px-3">Unit Diizinkan</th>
                    <th className="py-2.5 px-3">Unit Dilarang</th>
                    <th className="py-2.5 px-3">Vendor Prioritas</th>
                    <th className="py-2.5 px-3">Jam Muat</th>
                    {canEdit && <th className="py-2.5 px-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {master.customers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {c.name}
                      </td>
                      <td className="py-2.5 px-3">{c.defaultPickup || '-'}</td>
                      <td className="py-2.5 px-3">
                        {c.allowedUnitTypes.length > 0
                          ? c.allowedUnitTypes.join(', ')
                          : 'Semua'}
                      </td>
                      <td className="py-2.5 px-3 text-red-700">
                        {c.forbiddenUnitTypes.length > 0
                          ? c.forbiddenUnitTypes.join(', ')
                          : '-'}
                      </td>
                      <td className="py-2.5 px-3">{c.priorityVendor || '-'}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {c.defaultLoadingTime || '-'}
                      </td>
                      {canEdit && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => startEditCustomer(c)}
                              aria-label={`Edit customer ${c.name}`}
                              className="text-xs text-blue-700 hover:text-blue-900 font-medium cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteTarget({
                                  kind: 'customer',
                                  id: c.id,
                                  label: `Customer ${c.name}`,
                                  warning:
                                    'Aturan pickup, rute, dan batas unit customer ini akan dihapus. Data order historis tetap aman.',
                                })
                              }
                              aria-label={`Hapus customer ${c.name}`}
                              className="text-xs text-red-600 hover:text-red-800 font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Hapus
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="master-delete-title"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg">
            <div className="space-y-1">
              <h3
                id="master-delete-title"
                className="text-base font-semibold text-slate-900"
              >
                Hapus {deleteTarget.label}?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {deleteTarget.warning}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? 'Menghapus...' : 'Ya, Hapus Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
