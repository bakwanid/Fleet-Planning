import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  FileSpreadsheet,
  Upload,
  Plus,
  Download,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  Search,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { downloadSampleExcelTemplate } from '../lib/exportUtils';
import {
  buildWhatsAppUrl,
  DEFAULT_EXCEL_COLUMN_MAP,
  normalizeNopol,
  normalizeUnitType,
  parseExcelRows,
} from '../lib/fleetRules';
import {
  filterOrdersList,
  getDistinctPickups,
  getDistinctProjects,
  type OrderAllocationFilter,
} from '../lib/searchFilters';
import {
  buildManualDestination,
  clampMultidropCount,
  extractUnitAutofillFields,
  findUnitByDriverInput,
  findUnitByNopolInput,
  formatMultidropNote,
  MAX_MULTIDROP_STOPS,
  resizeMultidropDestinations,
  searchUnitSuggestions,
} from '../lib/manualOrderHelpers';
import type {
  FleetOrder,
  FleetUnit,
  MasterDataBundle,
  TripStatus,
} from '../types/fleet';

interface OrdersImportViewProps {
  master: MasterDataBundle;
  planDate: string;
  orders: FleetOrder[];
  canEdit: boolean;
  onRefreshOrders: () => Promise<void>;
  onRefreshMaster: () => Promise<void>;
  onGoToPlanning: () => void;
}

const MAPPING_FIELDS: Array<{ key: string; label: string; required?: boolean }> = [
  { key: 'planDate', label: 'Tanggal Plan (DATE)', required: true },
  { key: 'deliveryDate', label: 'Tanggal Kirim (DELIVERY DATE)' },
  { key: 'project', label: 'Customer / Project', required: true },
  { key: 'pickup', label: 'Lokasi Pickup' },
  { key: 'route', label: 'Rute' },
  { key: 'destination', label: 'Tujuan (DESTINATION)', required: true },
  { key: 'colly', label: 'Koli (COLLY)' },
  { key: 'qtyReq', label: 'Qty Req' },
  { key: 'unitCharge', label: 'Unit Diminta (UNIT CHARGE)' },
  { key: 'qtyAllocated', label: 'Qty Allocated' },
  { key: 'actualUnit', label: 'Unit Aktual (ACTUAL UNIT)' },
  { key: 'vendorName', label: 'Vendor (Allocation)' },
  { key: 'nopol', label: 'Nopol' },
  { key: 'driverName', label: 'Driver' },
  { key: 'driverPhone', label: 'No. HP Driver (WA)' },
  { key: 'status', label: 'Status Trip' },
  { key: 'noted', label: 'Catatan / Console (NOTED)' },
  { key: 'remarks', label: 'Jam Muat (REMARKS)' },
  { key: 'atd', label: 'ATD' },
  { key: 'pic', label: 'PIC' },
  { key: 'week', label: 'Week' },
  { key: 'monthLabel', label: 'Month' },
];

export const OrdersImportView: React.FC<OrdersImportViewProps> = ({
  master,
  planDate,
  orders,
  canEdit,
  onRefreshOrders,
  onRefreshMaster,
  onGoToPlanning,
}) => {
  const [showManual, setShowManual] = useState(true);
  const [showImportExcel, setShowImportExcel] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Order list search & filters
  const [orderSearch, setOrderSearch] = useState('');
  const [orderProjectFilter, setOrderProjectFilter] = useState('');
  const [orderPickupFilter, setOrderPickupFilter] = useState('');
  const [orderAllocFilter, setOrderAllocFilter] = useState<OrderAllocationFilter>('all');

  // Manual order state
  const [mDate, setMDate] = useState(planDate);
  const [mDeliveryDate, setMDeliveryDate] = useState(planDate);
  const [mDeliveryTouched, setMDeliveryTouched] = useState(false);
  useEffect(() => {
    setMDate(planDate);
    setMDeliveryDate(planDate);
    setMDeliveryTouched(false);
  }, [planDate]);
  const [mProject, setMProject] = useState(master.customers[0]?.name || 'NIKE');
  const [mPickup, setMPickup] = useState(master.customers[0]?.defaultPickup || 'F14');
  const [mRoute, setMRoute] = useState('');
  const [mDestination, setMDestination] = useState('');
  const [mMultidropCount, setMMultidropCount] = useState(0);
  const [mMultidropDestinations, setMMultidropDestinations] = useState<string[]>([]);
  const [mColly, setMColly] = useState('25');
  const [mUnitCharge, setMUnitCharge] = useState('CDE');
  const [mActualUnit, setMActualUnit] = useState('');
  const [mVendor, setMVendor] = useState('');
  const [mNopol, setMNopol] = useState('');
  const [mDriver, setMDriver] = useState('');
  const [mDriverPhone, setMDriverPhone] = useState('');
  const [mStatus, setMStatus] = useState<TripStatus>('Contract');
  const [mRit, setMRit] = useState('1');
  const [mNoted, setMNoted] = useState('');
  const [mRemarks, setMRemarks] = useState(
    master.customers[0]?.defaultLoadingTime || 'Jam 08:00'
  );
  const [mAtd, setMAtd] = useState('');
  const [mMatchedUnit, setMMatchedUnit] = useState<FleetUnit | null>(null);
  const [nopolDropdownOpen, setNopolDropdownOpen] = useState(false);
  const [driverDropdownOpen, setDriverDropdownOpen] = useState(false);

  // Excel import state
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('Data Plan All');
  const [templateCustomer, setTemplateCustomer] = useState('DEFAULT');
  const [columnMap, setColumnMap] = useState<Record<string, string>>(
    () =>
      master.importTemplates.find((t) => t.customerName === 'DEFAULT')
        ?.columnMap || DEFAULT_EXCEL_COLUMN_MAP
  );
  const [existingDupKeys, setExistingDupKeys] = useState<Set<string>>(new Set());
  const [previewTab, setPreviewTab] = useState<'valid' | 'problem'>('valid');

  const handleProjectChange = (proj: string) => {
    setMProject(proj);
    const cust = master.customers.find((c) => c.name === proj);
    if (cust) {
      if (cust.defaultPickup) setMPickup(cust.defaultPickup);
      if (cust.defaultLoadingTime) setMRemarks(cust.defaultLoadingTime);
    }
  };

  const nopolSuggestions = useMemo(
    () => searchUnitSuggestions(mNopol, master.units, 'nopol', 8),
    [mNopol, master.units]
  );

  const driverSuggestions = useMemo(
    () => searchUnitSuggestions(mDriver, master.units, 'driver', 8),
    [mDriver, master.units]
  );

  const handleMultidropCountChange = (rawNext: number | string) => {
    const next = clampMultidropCount(rawNext);
    setMMultidropCount(next);
    setMMultidropDestinations((prev) => resizeMultidropDestinations(prev, next));
  };

  const applyUnitAutofill = (unit: FleetUnit, preserveField?: 'nopol' | 'driver') => {
    const fields = extractUnitAutofillFields(unit);
    if (preserveField !== 'nopol') setMNopol(fields.nopol);
    if (preserveField !== 'driver') setMDriver(fields.driverName);
    setMVendor(fields.vendorName);
    setMActualUnit(fields.actualUnit);
    setMDriverPhone(fields.driverPhone);
    setMStatus(fields.status);
    setMMatchedUnit(unit);
  };

  const handleNopolInputChange = (val: string) => {
    setMNopol(val);
    setNopolDropdownOpen(true);
    const matched = findUnitByNopolInput(val, master.units);
    if (matched) {
      applyUnitAutofill(matched, 'nopol');
    } else if (mMatchedUnit) {
      setMMatchedUnit(null);
    }
  };

  const handleDriverInputChange = (val: string) => {
    setMDriver(val);
    setDriverDropdownOpen(true);
    const matched = findUnitByDriverInput(val, master.units, false);
    if (matched) {
      applyUnitAutofill(matched, 'driver');
    } else if (mMatchedUnit) {
      setMMatchedUnit(null);
    }
  };

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const destResult = buildManualDestination(
      mDestination,
      mMultidropDestinations,
      mMultidropCount
    );
    if (destResult.error) {
      setError(destResult.error);
      return;
    }

    setSaving(true);
    try {
      await api.createOrder({
        planDate: mDate,
        deliveryDate: mDeliveryDate || mDate,
        project: mProject,
        pickup: mPickup,
        route: mRoute,
        destination: destResult.destination,
        colly: Number(mColly) || 0,
        unitCharge: normalizeUnitType(mUnitCharge, master.unitTypeAliases),
        actualUnit: mActualUnit
          ? normalizeUnitType(mActualUnit, master.unitTypeAliases)
          : '',
        vendorName: mVendor,
        nopol: normalizeNopol(mNopol),
        driverName: mDriver,
        driverPhone: mDriverPhone,
        status: mStatus,
        rit: Math.max(1, Number(mRit) || 1),
        noted: formatMultidropNote(mNoted, destResult.dropCount),
        remarks: mRemarks,
        atd: mAtd,
        allocatedUnitId: mMatchedUnit?.id ?? null,
      });
      setMDestination('');
      setMMultidropCount(0);
      setMMultidropDestinations([]);
      setMNoted('');
      setMNopol('');
      setMVendor('');
      setMActualUnit('');
      setMDriver('');
      setMDriverPhone('');
      setMAtd('');
      setMMatchedUnit(null);
      setMDeliveryTouched(false);
      setNotice('Order baru berhasil disimpan.');
      await onRefreshOrders();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      const [buffer, dupRes] = await Promise.all([
        file.arrayBuffer(),
        api.getDuplicateKeys(),
      ]);
      const wb = XLSX.read(buffer, { type: 'array' });
      setWorkbook(wb);
      setSheetNames(wb.SheetNames);
      const preferredSheet =
        wb.SheetNames.find(
          (s) => s.trim().toLowerCase() === 'data plan all'
        ) || wb.SheetNames[0];
      setSelectedSheet(preferredSheet);
      setExistingDupKeys(new Set(dupRes.keys));
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca file Excel. Pastikan format .xlsx / .xls valid.'
      );
    }
  };

  const rawRows = useMemo(() => {
    if (!workbook || !selectedSheet) return [];
    const ws = workbook.Sheets[selectedSheet];
    if (!ws) return [];
    return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: '',
    });
  }, [workbook, selectedSheet]);

  const detectedHeaders = useMemo(() => {
    const keys = new Set<string>();
    rawRows.slice(0, 15).forEach((r) => {
      Object.keys(r).forEach((k) => keys.add(k));
    });
    return Array.from(keys);
  }, [rawRows]);

  const parsedResult = useMemo(() => {
    if (rawRows.length === 0) return { validRows: [], problemRows: [] };
    return parseExcelRows(
      rawRows,
      columnMap,
      master.vendors,
      master.vendorAliases,
      master.unitTypeAliases,
      existingDupKeys
    );
  }, [
    rawRows,
    columnMap,
    master.vendors,
    master.vendorAliases,
    master.unitTypeAliases,
    existingDupKeys,
  ]);

  const handleLoadTemplate = (custName: string) => {
    setTemplateCustomer(custName);
    const found = master.importTemplates.find(
      (t) => t.customerName === custName
    );
    if (found) {
      setColumnMap(found.columnMap);
      if (found.sheetName && sheetNames.includes(found.sheetName)) {
        setSelectedSheet(found.sheetName);
      }
    } else {
      setColumnMap(DEFAULT_EXCEL_COLUMN_MAP);
    }
  };

  const handleSaveTemplate = async () => {
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await api.saveImportTemplate(templateCustomer, selectedSheet, columnMap);
      await onRefreshMaster();
      setNotice(`Template mapping untuk ${templateCustomer} berhasil disimpan.`);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmImport = async () => {
    if (parsedResult.validRows.length === 0) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const res = await api.importOrders(parsedResult.validRows);
      setNotice(
        `Berhasil mengimpor ${res.insertedCount} order. Duplikat dilewati: ${res.skippedDuplicates}.`
      );
      const dupRes = await api.getDuplicateKeys();
      setExistingDupKeys(new Set(dupRes.keys));
      await onRefreshOrders();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const availableOrderProjects = useMemo(() => {
    const merged = new Set([
      ...master.customers.map((c) => c.name),
      ...getDistinctProjects(orders),
    ]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
  }, [master.customers, orders]);

  const availableOrderPickups = useMemo(() => getDistinctPickups(orders), [orders]);

  const filteredOrders = useMemo(
    () =>
      filterOrdersList(orders, {
        query: orderSearch,
        project: orderProjectFilter,
        pickup: orderPickupFilter,
        allocationOrStatus: orderAllocFilter,
      }),
    [orders, orderSearch, orderProjectFilter, orderPickupFilter, orderAllocFilter]
  );

  const hasOrderListFilter = Boolean(
    orderSearch.trim() ||
      orderProjectFilter ||
      orderPickupFilter ||
      orderAllocFilter !== 'all'
  );

  const resetOrderListFilters = () => {
    setOrderSearch('');
    setOrderProjectFilter('');
    setOrderPickupFilter('');
    setOrderAllocFilter('all');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Order Pengiriman &amp; Import Excel
          </h2>
          <p className="text-sm text-slate-500">
            Impor sheet Data Plan All dengan template mapping per customer, normalisasi otomatis, dan deteksi duplikat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <>
              <button
                id="toggle-manual-order"
                type="button"
                aria-expanded={showManual}
                onClick={() => setShowManual((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  showManual
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                {showManual ? 'Sembunyikan Input Manual' : 'Tampilkan Input Manual'}
              </button>
              <button
                id="toggle-import-excel"
                type="button"
                aria-expanded={showImportExcel}
                onClick={() => setShowImportExcel((prev) => !prev)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  showImportExcel
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {showImportExcel ? 'Sembunyikan Import Excel' : 'Tampilkan Import Excel'}
                {showImportExcel ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onGoToPlanning}
            className="px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Lihat di Planning Board
          </button>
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
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
          {notice}
        </div>
      )}

      {showManual && canEdit && (
        <form
          id="manual-order-section"
          onSubmit={handleCreateManualOrder}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Input Order Pengiriman Manual
            </h3>
            <button
              type="button"
              onClick={() => setShowManual(false)}
              className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              Sembunyikan
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label
                htmlFor="manual-plan-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Tanggal Plan
              </label>
              <input
                id="manual-plan-date"
                type="date"
                required
                value={mDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setMDate(val);
                  if (!mDeliveryTouched) setMDeliveryDate(val);
                }}
                className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="manual-delivery-date"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Tanggal Kirim
              </label>
              <input
                id="manual-delivery-date"
                type="date"
                required
                value={mDeliveryDate}
                onChange={(e) => {
                  setMDeliveryDate(e.target.value);
                  setMDeliveryTouched(true);
                }}
                className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Project / Customer
              </label>
              <select
                value={mProject}
                onChange={(e) => handleProjectChange(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
              >
                {master.customers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Pickup &amp; Rute
              </label>
              <div className="flex gap-2">
                <input
                  value={mPickup}
                  onChange={(e) => setMPickup(e.target.value)}
                  placeholder="Pickup (F14)"
                  className="w-1/2 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
                <input
                  value={mRoute}
                  onChange={(e) => setMRoute(e.target.value)}
                  placeholder="Rute"
                  className="w-1/2 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="manual-destination"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {mMultidropCount > 0
                  ? 'Tujuan Utama / Area (opsional)'
                  : 'Tujuan (Destination) *'}
              </label>
              <input
                id="manual-destination"
                required={mMultidropCount === 0}
                value={mDestination}
                onChange={(e) => setMDestination(e.target.value)}
                placeholder={
                  mMultidropCount > 0
                    ? 'Area utama / kosongkan jika isi di multidrop'
                    : 'Nama toko / gudang tujuan'
                }
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="manual-multidrop-count"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Multidrop (Jumlah Titik)
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  id="manual-multidrop-dec"
                  type="button"
                  onClick={() => handleMultidropCountChange(mMultidropCount - 1)}
                  disabled={mMultidropCount <= 0}
                  aria-label="Kurangi titik multidrop"
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  -
                </button>
                <input
                  id="manual-multidrop-count"
                  type="number"
                  min={0}
                  max={MAX_MULTIDROP_STOPS}
                  value={mMultidropCount}
                  onChange={(e) => handleMultidropCountChange(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm text-center font-mono tabular-nums border border-slate-300 rounded-md"
                />
                <button
                  id="manual-multidrop-inc"
                  type="button"
                  onClick={() => handleMultidropCountChange(mMultidropCount + 1)}
                  disabled={mMultidropCount >= MAX_MULTIDROP_STOPS}
                  aria-label="Tambah titik multidrop"
                  className="px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  +
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {mMultidropCount > 0
                  ? `${mMultidropCount} kolom tujuan multidrop aktif`
                  : '0 = single drop (isi angka misal 3 untuk multidrop)'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jumlah Koli (COLLY) *
              </label>
              <input
                type="number"
                min={0}
                required
                value={mColly}
                onChange={(e) => setMColly(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tipe Unit Diminta
              </label>
              <select
                value={mUnitCharge}
                onChange={(e) => setMUnitCharge(e.target.value)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
              >
                {master.unitTypes.map((t) => (
                  <option key={t.id} value={t.code}>
                    {t.code}
                  </option>
                ))}
              </select>
            </div>

            {mMultidropCount > 0 && (
              <div
                id="manual-multidrop-fields"
                className="col-span-full bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Kolom Tujuan Multidrop ({mMultidropCount} Titik)
                  </span>
                  <button
                    type="button"
                    onClick={() => handleMultidropCountChange(0)}
                    className="text-xs text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    Batalkan Multidrop
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {mMultidropDestinations.map((stopVal, idx) => (
                    <div key={`multidrop-${idx}`}>
                      <label
                        htmlFor={`manual-multidrop-dest-${idx + 1}`}
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Tujuan Multidrop {idx + 1} *
                      </label>
                      <input
                        id={`manual-multidrop-dest-${idx + 1}`}
                        required
                        value={stopVal}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setMMultidropDestinations((prev) =>
                            prev.map((item, i) => (i === idx ? nextVal : item))
                          );
                        }}
                        placeholder={`Tujuan drop ke-${idx + 1}`}
                        className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Status Trip
              </label>
              <select
                value={mStatus}
                onChange={(e) => setMStatus(e.target.value as TripStatus)}
                className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="Contract">Contract</option>
                <option value="On-call">On-call</option>
                <option value="Dedicated">Dedicated</option>
                <option value="DSV">DSV</option>
                <option value="Reroute">Reroute</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rit
              </label>
              <input
                type="number"
                min={1}
                max={6}
                value={mRit}
                onChange={(e) => setMRit(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Jam Muat (REMARKS)
              </label>
              <input
                value={mRemarks}
                onChange={(e) => setMRemarks(e.target.value)}
                placeholder="Jam 08:00"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Catatan / Console (NOTED)
              </label>
              <input
                value={mNoted}
                onChange={(e) => setMNoted(e.target.value)}
                placeholder="Misal: CONSOLE 1"
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>

            <div className="relative">
              <label
                htmlFor="manual-nopol"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Nopol (opsional · auto-isi unit)
              </label>
              <input
                id="manual-nopol"
                autoComplete="off"
                value={mNopol}
                onFocus={() => setNopolDropdownOpen(true)}
                onBlur={() => {
                  setTimeout(() => setNopolDropdownOpen(false), 120);
                }}
                onChange={(e) => handleNopolInputChange(e.target.value)}
                placeholder="Ketik / pilih nopol unit"
                className="w-full px-3 py-1.5 text-sm font-mono uppercase border border-slate-300 rounded-md"
              />
              {nopolDropdownOpen && nopolSuggestions.length > 0 && (
                <div
                  id="manual-nopol-suggestions"
                  className="absolute z-20 left-0 right-0 mt-1 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-md shadow-lg divide-y divide-slate-100"
                >
                  {nopolSuggestions.map((u) => (
                    <button
                      key={`nopol-sug-${u.id}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applyUnitAutofill(u);
                        setNopolDropdownOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div>
                        <div className="font-mono font-semibold text-slate-900">
                          {u.nopol}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u.driverName || 'Tanpa driver'} · {u.vendorName || '-'}
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-medium rounded ${
                          u.status === 'maintenance'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {u.unitType}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label
                htmlFor="manual-vendor"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Vendor (opsional)
              </label>
              <input
                id="manual-vendor"
                value={mVendor}
                onChange={(e) => setMVendor(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="manual-actual-unit"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Unit Aktual (opsional)
              </label>
              <input
                id="manual-actual-unit"
                value={mActualUnit}
                onChange={(e) => setMActualUnit(e.target.value)}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="manual-driver"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Driver (auto-isi unit) &amp; ATD
              </label>
              <div className="flex gap-2">
                <div className="relative w-3/5">
                  <input
                    id="manual-driver"
                    autoComplete="off"
                    value={mDriver}
                    onFocus={() => setDriverDropdownOpen(true)}
                    onBlur={() => {
                      const uniqueMatch = !mMatchedUnit
                        ? findUnitByDriverInput(mDriver, master.units, true)
                        : null;
                      if (uniqueMatch) {
                        applyUnitAutofill(uniqueMatch);
                      }
                      setTimeout(() => setDriverDropdownOpen(false), 120);
                    }}
                    onChange={(e) => handleDriverInputChange(e.target.value)}
                    placeholder="Nama driver"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                  {driverDropdownOpen && driverSuggestions.length > 0 && (
                    <div
                      id="manual-driver-suggestions"
                      className="absolute z-20 left-0 right-0 min-w-[230px] mt-1 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-md shadow-lg divide-y divide-slate-100"
                    >
                      {driverSuggestions.map((u) => (
                        <button
                          key={`driver-sug-${u.id}`}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            applyUnitAutofill(u);
                            setDriverDropdownOpen(false);
                          }}
                          className="w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">
                              {u.driverName || '(Tanpa nama)'}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {u.nopol} · {u.vendorName || '-'}
                            </div>
                          </div>
                          <span className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 text-slate-700">
                            {u.unitType}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <input
                  value={mAtd}
                  onChange={(e) => setMAtd(e.target.value)}
                  placeholder="ATD"
                  className="w-2/5 px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="manual-driver-phone"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                No. HP / WA Driver (opsional)
              </label>
              <input
                id="manual-driver-phone"
                type="tel"
                value={mDriverPhone}
                onChange={(e) => setMDriverPhone(e.target.value)}
                placeholder="08123456789"
                className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>

            {mMatchedUnit && (
              <div
                id="manual-unit-autofill-badge"
                className={`col-span-full px-3 py-2 rounded-md border text-xs flex flex-wrap items-center justify-between gap-2 ${
                  mMatchedUnit.status === 'maintenance'
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>
                  {mMatchedUnit.status === 'maintenance'
                    ? `Detail unit terisi otomatis (${mMatchedUnit.nopol} · ${mMatchedUnit.unitType} · ${mMatchedUnit.vendorName || '-'}), namun unit berstatus maintenance.`
                    : `Detail unit terisi otomatis dari Master: ${mMatchedUnit.nopol} · ${mMatchedUnit.unitType} · ${mMatchedUnit.vendorName || '-'}${mMatchedUnit.driverName ? ` · Driver: ${mMatchedUnit.driverName}` : ''}`}
                </span>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Order'}
            </button>
          </div>
        </form>
      )}

      {showImportExcel && (
        <div id="import-excel-section" className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-blue-700" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Import Excel (Data Plan All)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportExcel(false)}
                className="text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                Sembunyikan
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg cursor-pointer inline-flex items-center gap-2 transition-colors">
                  <Upload className="w-4 h-4" />
                  Pilih File Excel (.xlsx / .xls)
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => downloadSampleExcelTemplate(planDate)}
                  className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg cursor-pointer inline-flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Contoh Excel (Data Plan All)
                </button>
              </div>

              {sheetNames.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-500">Sheet aktif:</span>
                  <select
                    aria-label="Pilih sheet Excel"
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                    className="px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    {sheetNames.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Mapping template per customer */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-slate-500" />
                  <span className="text-xs font-semibold text-slate-800">
                    Mapping Kolom per Customer
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Template mapping customer"
                    value={templateCustomer}
                    onChange={(e) => handleLoadTemplate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    <option value="DEFAULT">DEFAULT (Data Plan All)</option>
                    {master.customers.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleSaveTemplate}
                      disabled={saving}
                      className="px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      Simpan Template Mapping
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2.5">
                {MAPPING_FIELDS.map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1 truncate">
                      {field.label}
                      {field.required && <span className="text-red-600"> *</span>}
                    </label>
                    {detectedHeaders.length > 0 ? (
                      <select
                        value={columnMap[field.key] || ''}
                        onChange={(e) =>
                          setColumnMap((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="">-- Abaikan --</option>
                        {detectedHeaders.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={columnMap[field.key] || ''}
                        onChange={(e) =>
                          setColumnMap((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {rawRows.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('valid')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                      previewTab === 'valid'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Baris Valid ({parsedResult.validRows.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('problem')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 cursor-pointer ${
                      previewTab === 'problem'
                        ? 'bg-red-50 text-red-800 border border-red-200'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Bermasalah / Duplikat ({parsedResult.problemRows.length})
                  </button>
                </div>

                {canEdit && parsedResult.validRows.length > 0 && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleConfirmImport}
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    {saving
                      ? 'Menyimpan...'
                      : `Simpan ${parsedResult.validRows.length} Order Valid`}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                {previewTab === 'valid' ? (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="py-2 px-3">Baris</th>
                        <th className="py-2 px-3">Tgl Plan</th>
                        <th className="py-2 px-3">Tgl Kirim</th>
                        <th className="py-2 px-3">Project</th>
                        <th className="py-2 px-3">Pickup</th>
                        <th className="py-2 px-3">Tujuan</th>
                        <th className="py-2 px-3 text-right">Koli</th>
                        <th className="py-2 px-3">Unit Charge</th>
                        <th className="py-2 px-3">Vendor</th>
                        <th className="py-2 px-3">Nopol</th>
                        <th className="py-2 px-3">Driver / WA</th>
                        <th className="py-2 px-3">Status / Rit</th>
                        <th className="py-2 px-3">Console / Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {parsedResult.validRows.map((r) => {
                        const waUrl = buildWhatsAppUrl(r.driverPhone);
                        const hasCustomDeliv =
                          r.deliveryDate && r.deliveryDate !== r.planDate;
                        return (
                          <tr key={r.rowIndex}>
                            <td className="py-2 px-3 font-mono tabular-nums text-slate-400">
                              #{r.rowIndex}
                            </td>
                            <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                              {r.planDate}
                            </td>
                            <td
                              className={`py-2 px-3 font-mono tabular-nums whitespace-nowrap ${
                                hasCustomDeliv
                                  ? 'text-blue-700 font-semibold'
                                  : 'text-slate-600'
                              }`}
                            >
                              {r.deliveryDate || r.planDate}
                            </td>
                            <td className="py-2 px-3 font-semibold">{r.project}</td>
                            <td className="py-2 px-3">{r.pickup || '-'}</td>
                            <td className="py-2 px-3">{r.destination}</td>
                            <td className="py-2 px-3 text-right font-mono tabular-nums">
                              {r.colly}
                            </td>
                            <td className="py-2 px-3">{r.unitCharge || '-'}</td>
                            <td className="py-2 px-3">{r.vendorName || '-'}</td>
                            <td className="py-2 px-3 font-mono">{r.nopol || '-'}</td>
                            <td className="py-2 px-3">
                              <div>{r.driverName || '-'}</div>
                              {waUrl && (
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 hover:underline"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  {r.driverPhone}
                                </a>
                              )}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap">
                              {r.status} · Rit {r.rit}
                            </td>
                            <td className="py-2 px-3 text-slate-600">
                              {[r.consoleGroup, r.noted, r.remarks]
                                .filter(Boolean)
                                .join(' · ') || '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : parsedResult.problemRows.length === 0 ? (
                  <p className="p-6 text-xs text-slate-500">
                    Tidak ada baris bermasalah atau duplikat.
                  </p>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-red-50 border-b border-red-200 text-red-800">
                        <th className="py-2 px-3">Baris</th>
                        <th className="py-2 px-3">Tanggal</th>
                        <th className="py-2 px-3">Project</th>
                        <th className="py-2 px-3">Tujuan</th>
                        <th className="py-2 px-3">Nopol</th>
                        <th className="py-2 px-3">Keterangan Masalah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {parsedResult.problemRows.map((r) => (
                        <tr key={r.rowIndex}>
                          <td className="py-2 px-3 font-mono tabular-nums">
                            #{r.rowIndex}
                          </td>
                          <td className="py-2 px-3 font-mono">
                            {r.planDate || '(kosong/salah)'}
                          </td>
                          <td className="py-2 px-3">{r.project || '(kosong)'}</td>
                          <td className="py-2 px-3">{r.destination || '(kosong)'}</td>
                          <td className="py-2 px-3 font-mono">{r.nopol || '-'}</td>
                          <td className="py-2 px-3 text-red-700 font-medium">
                            {r.issues.join('; ')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Orders list for selected planDate */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Order Tanggal {planDate} ({filteredOrders.length}
              {hasOrderListFilter ? ` dari ${orders.length}` : ''})
            </h3>
            {hasOrderListFilter && (
              <button
                id="orders-list-reset"
                type="button"
                onClick={resetOrderListFilters}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Reset Filter
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="orders-list-search"
                type="search"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Cari project, pickup, tujuan, nopol, driver, catatan..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              id="orders-list-project"
              aria-label="Filter Project"
              value={orderProjectFilter}
              onChange={(e) => setOrderProjectFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Project</option>
              {availableOrderProjects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              id="orders-list-pickup"
              aria-label="Filter Pickup"
              value={orderPickupFilter}
              onChange={(e) => setOrderPickupFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Pickup</option>
              {availableOrderPickups.map((pk) => (
                <option key={pk} value={pk}>
                  Pickup: {pk}
                </option>
              ))}
            </select>

            <select
              id="orders-list-status"
              aria-label="Filter Status dan Alokasi"
              value={orderAllocFilter}
              onChange={(e) =>
                setOrderAllocFilter(e.target.value as OrderAllocationFilter)
              }
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">Semua Status / Alokasi</option>
              <option value="allocated">Sudah Alokasi</option>
              <option value="unallocated">Belum Alokasi</option>
              <option value="Contract">Contract</option>
              <option value="On-call">On-call</option>
              <option value="Dedicated">Dedicated</option>
              <option value="DSV">DSV</option>
              <option value="Reroute">Reroute</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <th className="py-2.5 px-4">Project</th>
                <th className="py-2.5 px-4">Pickup</th>
                <th className="py-2.5 px-4">Tujuan</th>
                <th className="py-2.5 px-4">Tgl Kirim</th>
                <th className="py-2.5 px-4 text-right">Koli</th>
                <th className="py-2.5 px-4">Unit</th>
                <th className="py-2.5 px-4">Nopol</th>
                <th className="py-2.5 px-4">Driver / WA</th>
                <th className="py-2.5 px-4">Status · Rit</th>
                <th className="py-2.5 px-4">Jam Muat</th>
                {canEdit && <th className="py-2.5 px-4 text-right">Hapus</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEdit ? 11 : 10}
                    className="py-6 px-4 text-center text-slate-500"
                  >
                    {orders.length === 0
                      ? `Belum ada order pada tanggal ${planDate}.`
                      : 'Tidak ada order yang cocok dengan filter atau pencarian saat ini.'}
                  </td>
                </tr>
              ) : (
                filteredOrders.map((o) => {
                  const waUrl = buildWhatsAppUrl(o.driverPhone);
                  const effectiveDeliv = o.deliveryDate || o.planDate;
                  return (
                    <tr key={o.id} className="hover:bg-slate-50">
                      <td className="py-2 px-4 font-semibold">{o.project}</td>
                      <td className="py-2 px-4">{o.pickup || '-'}</td>
                      <td className="py-2 px-4">
                        {o.destination}
                        {o.consoleGroup && (
                          <span className="ml-2 text-xs text-blue-700 font-medium">
                            [{o.consoleGroup}]
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-4 font-mono whitespace-nowrap">
                        {canEdit ? (
                          <input
                            type="date"
                            aria-label={`Tanggal kirim ${o.project} ${o.destination}`}
                            value={effectiveDeliv}
                            onChange={async (e) => {
                              const nextDeliv = e.target.value;
                              if (!nextDeliv) return;
                              try {
                                await api.updateOrder(o.id, {
                                  deliveryDate: nextDeliv,
                                });
                                await onRefreshOrders();
                              } catch (err: unknown) {
                                setError((err as Error).message);
                              }
                            }}
                            className={`px-2 py-1 text-xs font-mono border rounded ${
                              effectiveDeliv !== o.planDate
                                ? 'border-blue-300 bg-blue-50 text-blue-800 font-semibold'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          />
                        ) : (
                          <span
                            className={
                              effectiveDeliv !== o.planDate
                                ? 'text-blue-700 font-semibold'
                                : ''
                            }
                          >
                            {effectiveDeliv}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-4 text-right font-mono tabular-nums">
                        {o.colly}
                      </td>
                      <td className="py-2 px-4">
                        {o.actualUnit || o.unitCharge || '-'}
                      </td>
                      <td className="py-2 px-4 font-mono">
                        {o.nopol || (
                          <span className="text-slate-400 font-sans">Belum</span>
                        )}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <div className="text-slate-800">{o.driverName || '-'}</div>
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Chat WhatsApp driver ${o.driverName || o.nopol || o.destination}`}
                            className="inline-flex items-center gap-1 text-xs font-mono text-emerald-700 hover:text-emerald-800 hover:underline mt-0.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                            {o.driverPhone}
                          </a>
                        )}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        {o.status} · Rit {o.rit}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        {o.remarks || '-'}
                      </td>
                      {canEdit && (
                        <td className="py-2 px-4 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteOrder(o.id);
                              await onRefreshOrders();
                            }}
                            aria-label={`Hapus order ${o.project} ${o.destination}`}
                            className="text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
