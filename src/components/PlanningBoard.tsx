import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  FileText,
  Plus,
  Share2,
  Sparkles,
  Truck,
  Undo2,
  CopyPlus,
  Check,
  X,
  MessageCircle,
  ChevronDown,
  ChevronUp,
  Search,
} from 'lucide-react';
import { api } from '../lib/api';
import { exportPlanningToExcel, exportPlanningToPdf } from '../lib/exportUtils';
import {
  buildWhatsAppUrl,
  checkCustomerRules,
  checkUnitRitConflict,
  formatWhatsAppSummary,
  getTodayLocalIsoDate,
  normalizeNopol,
  normalizeUnitType,
  shiftIsoDate,
  suggestUnitForOrder,
  validateMinimumKoli,
  type UnitSuggestion,
} from '../lib/fleetRules';
import { filterFleetUnit } from '../lib/searchFilters';
import type {
  FleetOrder,
  FleetUnit,
  MasterDataBundle,
  TripStatus,
} from '../types/fleet';

interface PlanningBoardProps {
  master: MasterDataBundle;
  planDate: string;
  onChangePlanDate: (date: string) => void;
  orders: FleetOrder[];
  canEdit: boolean;
  onRefreshOrders: () => Promise<void>;
  onRefreshMaster: () => Promise<void>;
}

export const PlanningBoard: React.FC<PlanningBoardProps> = ({
  master,
  planDate,
  onChangePlanDate,
  orders,
  canEdit,
  onRefreshOrders,
  onRefreshMaster,
}) => {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchOrder, setSearchOrder] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'kontrak' | 'oncall'>('all');
  const [unitSearch, setUnitSearch] = useState('');
  const [showUsedUnits, setShowUsedUnits] = useState(true);
  const [showAvailableUnits, setShowAvailableUnits] = useState(true);
  const [dragOrderId, setDragOrderId] = useState<number | null>(null);
  const [selectedOrderForAssign, setSelectedOrderForAssign] = useState<FleetOrder | null>(null);
  const [copiedWa, setCopiedWa] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);

  // Allocation Modal State
  const [allocModalOrder, setAllocModalOrder] = useState<FleetOrder | null>(null);
  const [allocUnitId, setAllocUnitId] = useState<number>(0);
  const [allocRit, setAllocRit] = useState<number>(1);
  const [allocDeliveryDate, setAllocDeliveryDate] = useState<string>('');
  const [allocActualUnit, setAllocActualUnit] = useState<string>('');
  const [allocStatus, setAllocStatus] = useState<TripStatus>('Contract');
  const [allocConsole, setAllocConsole] = useState<string>('');
  const [allocRemarks, setAllocRemarks] = useState<string>('');
  const [allocDriver, setAllocDriver] = useState<string>('');
  const [allocDriverPhone, setAllocDriverPhone] = useState<string>('');
  const [allocMinConfirmed, setAllocMinConfirmed] = useState<boolean>(false);
  const [allocMinReason, setAllocMinReason] = useState<string>('');
  const [submittingAlloc, setSubmittingAlloc] = useState(false);

  // Suggestion Modal State
  const [suggestOrder, setSuggestOrder] = useState<FleetOrder | null>(null);
  const [suggestions, setSuggestions] = useState<UnitSuggestion[]>([]);

  // Quick On-Call Unit Modal State
  const [showOnCallModal, setShowOnCallModal] = useState(false);
  const [ocVendorId, setOcVendorId] = useState<number>(
    () => master.vendors.find((v) => v.type === 'On-call')?.id || master.vendors[0]?.id || 0
  );
  const [ocUnitType, setOcUnitType] = useState('CDE');
  const [ocNopol, setOcNopol] = useState('');
  const [ocDriver, setOcDriver] = useState('');
  const [ocDriverPhone, setOcDriverPhone] = useState('');

  // Copy Plan Modal State
  const [showCopyModal, setShowCopyModal] = useState(false);
  const [copySourceDate, setCopySourceDate] = useState(() =>
    shiftIsoDate(planDate, -1)
  );
  const todayIso = getTodayLocalIsoDate();

  const unallocatedOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.allocatedUnitId || o.nopol) return false;
      if (projectFilter && o.project !== projectFilter) return false;
      if (searchOrder.trim()) {
        const q = searchOrder.trim().toLowerCase();
        return (
          o.project.toLowerCase().includes(q) ||
          o.destination.toLowerCase().includes(q) ||
          o.pickup.toLowerCase().includes(q) ||
          o.consoleGroup.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, projectFilter, searchOrder]);

  const allocatedOrders = useMemo(
    () => orders.filter((o) => Boolean(o.allocatedUnitId || o.nopol)),
    [orders]
  );

  // Lookup map by unit ID and normalized nopol so orders imported/re-linked by nopol also group cleanly
  const unitByNopol = useMemo(() => {
    const map = new Map<string, FleetUnit>();
    for (const u of master.units) {
      map.set(normalizeNopol(u.nopol), u);
    }
    return map;
  }, [master.units]);

  // Group allocated orders by unitId -> rit -> FleetOrder[]
  const ordersByUnit = useMemo(() => {
    const map = new Map<number, Map<number, FleetOrder[]>>();
    for (const o of allocatedOrders) {
      const resolvedUnitId =
        o.allocatedUnitId ?? unitByNopol.get(normalizeNopol(o.nopol))?.id;
      if (!resolvedUnitId) continue;
      let ritMap = map.get(resolvedUnitId);
      if (!ritMap) {
        ritMap = new Map();
        map.set(resolvedUnitId, ritMap);
      }
      const list = ritMap.get(o.rit) ?? [];
      list.push(o);
      ritMap.set(o.rit, list);
    }
    return map;
  }, [allocatedOrders, unitByNopol]);

  const kpiStats = useMemo(() => {
    const usedContractUnitIds = new Set<number>();
    const usedOnCallUnitIds = new Set<number>();

    for (const o of allocatedOrders) {
      const resolvedUnitId =
        o.allocatedUnitId ?? unitByNopol.get(normalizeNopol(o.nopol))?.id;
      if (!resolvedUnitId) continue;
      const unit = master.units.find((u) => u.id === resolvedUnitId);
      if (unit && (unit.isOnCall || unit.vendorType === 'On-call' || o.status === 'On-call')) {
        usedOnCallUnitIds.add(resolvedUnitId);
      } else {
        usedContractUnitIds.add(resolvedUnitId);
      }
    }

    return {
      totalOrders: orders.length,
      unallocated: orders.filter((o) => !o.allocatedUnitId && !o.nopol).length,
      contractUsed: usedContractUnitIds.size,
      onCallUsed: usedOnCallUnitIds.size,
    };
  }, [orders, allocatedOrders, master.units, unitByNopol]);

  const { usedUnits, availableUnits } = useMemo(() => {
    const getUnitOrdersList = (unitId: number): FleetOrder[] => {
      const ritMap = ordersByUnit.get(unitId);
      if (!ritMap) return [];
      return Array.from(ritMap.values()).flat();
    };

    const used = master.units
      .filter(
        (u) =>
          ordersByUnit.has(u.id) &&
          filterFleetUnit(u, getUnitOrdersList(u.id), {
            typeFilter: unitFilter,
            query: unitSearch,
          })
      )
      .sort((a, b) => a.nopol.localeCompare(b.nopol));

    const available = master.units
      .filter(
        (u) =>
          !ordersByUnit.has(u.id) &&
          filterFleetUnit(u, [], {
            typeFilter: unitFilter,
            query: unitSearch,
          })
      )
      .sort((a, b) => {
        const aMaint = a.status === 'maintenance' ? 1 : 0;
        const bMaint = b.status === 'maintenance' ? 1 : 0;
        if (aMaint !== bMaint) return aMaint - bMaint;
        return a.nopol.localeCompare(b.nopol);
      });

    return { usedUnits: used, availableUnits: available };
  }, [master.units, unitFilter, unitSearch, ordersByUnit]);

  const openAllocationModal = (
    order: FleetOrder,
    preselectedUnit?: FleetUnit,
    suggestedType?: string
  ) => {
    const unit = preselectedUnit || master.units.find((u) => u.status === 'aktif') || master.units[0];
    if (!unit) return;
    setAllocModalOrder(order);
    setAllocUnitId(unit.id);
    setAllocRit(order.rit || 1);
    setAllocDeliveryDate(order.deliveryDate || order.planDate || planDate);
    setAllocActualUnit(suggestedType || (order.unitCharge === 'GM' && unit.allowAsGm ? 'GM' : unit.unitType));
    setAllocStatus(
      unit.isOnCall || unit.vendorType === 'On-call' ? 'On-call' : order.status || 'Contract'
    );
    setAllocConsole(order.consoleGroup || '');
    setAllocRemarks(order.remarks || '');
    setAllocDriver(unit.driverName || '');
    setAllocDriverPhone(unit.driverPhone || order.driverPhone || '');
    setAllocMinConfirmed(false);
    setAllocMinReason(order.minKoliOverrideReason || '');
    setError(null);
  };

  // Live validations inside Allocation Modal
  const allocValidation = useMemo(() => {
    if (!allocModalOrder || !allocUnitId) return null;
    const unit = master.units.find((u) => u.id === allocUnitId);
    if (!unit) return null;

    const conflict = checkUnitRitConflict(
      orders,
      unit.id,
      allocRit,
      allocConsole,
      [allocModalOrder.id]
    );

    const customer = master.customers.find(
      (c) => c.name === allocModalOrder.project
    );
    const effectiveType = normalizeUnitType(allocActualUnit || unit.unitType);
    const customerCheck = checkCustomerRules(
      customer,
      effectiveType,
      unit.vendorName || ''
    );

    // Combine koli from other orders already on this unit + rit
    const existingRitOrders =
      ordersByUnit
        .get(unit.id)
        ?.get(allocRit)
        ?.filter((o) => o.id !== allocModalOrder.id) ?? [];
    const combinedKoli =
      existingRitOrders.reduce((s, o) => s + o.colly, 0) + allocModalOrder.colly;

    const minCheck = validateMinimumKoli(
      effectiveType,
      unit.minKoli,
      combinedKoli
    );

    return {
      unit,
      conflict,
      customerCheck,
      minCheck,
      combinedKoli,
    };
  }, [
    allocModalOrder,
    allocUnitId,
    allocRit,
    allocActualUnit,
    allocConsole,
    master.units,
    master.customers,
    orders,
    ordersByUnit,
  ]);

  const handleConfirmAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocModalOrder || !allocValidation) return;
    if (allocValidation.conflict.hasConflict) return;
    if (!allocValidation.minCheck.isValid) {
      if (!allocMinConfirmed || !allocMinReason.trim()) {
        setError(
          'Minimum koli belum terpenuhi. Centang konfirmasi dan isi alasan untuk melanjutkan.'
        );
        return;
      }
    }

    setSubmittingAlloc(true);
    setError(null);
    try {
      await api.allocateOrder(allocModalOrder.id, {
        planDate,
        deliveryDate: allocDeliveryDate || planDate,
        unitId: allocUnitId,
        rit: allocRit,
        actualUnit: allocActualUnit,
        status: allocStatus,
        consoleGroup: allocConsole,
        remarks: allocRemarks,
        driverName: allocDriver,
        driverPhone: allocDriverPhone,
        minKoliOverrideReason: !allocValidation.minCheck.isValid
          ? allocMinReason
          : '',
      });
      await onRefreshOrders();
      setAllocModalOrder(null);
      setSelectedOrderForAssign(null);
      setNotice(
        `Order ${allocModalOrder.project} (${allocModalOrder.destination}) dialokasikan ke ${allocValidation.unit.nopol} Rit ${allocRit}.`
      );
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setSubmittingAlloc(false);
    }
  };

  const handleOpenSuggest = (order: FleetOrder) => {
    const customer = master.customers.find((c) => c.name === order.project);
    const list = suggestUnitForOrder(order, master.units, orders, customer);
    setSuggestOrder(order);
    setSuggestions(list);
  };

  const handleCreateOnCallUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const autoNopol =
        normalizeNopol(ocNopol) ||
        `ONCALL${String(Math.floor(100 + Math.random() * 900))}`;
      await api.saveUnit({
        nopol: autoNopol,
        driverName: ocDriver || 'Driver On-call',
        driverPhone: ocDriverPhone.trim(),
        vendorId: ocVendorId,
        unitType: ocUnitType,
        status: 'aktif',
        minKoli: null,
        allowAsGm: false,
        isOnCall: true,
        notes: `Unit on-call dibuat pada ${planDate}`,
      });
      setShowOnCallModal(false);
      setOcNopol('');
      setOcDriver('');
      setOcDriverPhone('');
      setNotice(`Unit on-call ${autoNopol} (${ocUnitType}) ditambahkan.`);
      await onRefreshMaster();
    } catch (err: unknown) {
      setError((err as Error).message);
    }
  };

  const handleCopyPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.copyPlan(copySourceDate, planDate);
      setShowCopyModal(false);
      setNotice(
        res.copiedCount > 0
          ? `${res.copiedCount} baris planning disalin dari ${copySourceDate} ke ${planDate}.`
          : `Tidak ada data baru untuk disalin dari ${copySourceDate}.`
      );
      await onRefreshOrders();
    } catch (err: unknown) {
      setError((err as Error).message);
    }
  };

  const handleCopyWhatsApp = async () => {
    const text = formatWhatsAppSummary(planDate, orders);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      setNotice('Ringkasan WhatsApp disalin ke clipboard.');
      setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      setNotice('Ringkasan siap disalin.');
    }
  };

  const handleCreateShareLink = async () => {
    setError(null);
    try {
      const res = await api.createShareLink(planDate);
      const url = `${window.location.origin}/?share=${res.token}`;
      setShareUrl(url);
      try {
        await navigator.clipboard.writeText(url);
      } catch {
        // ignore
      }
      setNotice('Tautan read-only vendor dibuat dan disalin.');
    } catch (err: unknown) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      {/* Workspace Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="plan-date-picker"
              className="text-xs font-medium text-slate-600 whitespace-nowrap"
            >
              Tanggal Plan:
            </label>
            <input
              id="plan-date-picker"
              type="date"
              value={planDate}
              onChange={(e) => onChangePlanDate(e.target.value)}
              className="px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {planDate !== todayIso && (
              <button
                type="button"
                onClick={() => onChangePlanDate(todayIso)}
                className="px-2.5 py-1.5 text-xs font-medium bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-md cursor-pointer whitespace-nowrap"
              >
                Hari Ini
              </button>
            )}
          </div>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCopySourceDate(shiftIsoDate(planDate, -1));
                  setShowCopyModal(true);
                }}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <CopyPlus className="w-3.5 h-3.5" />
                Salin Plan
              </button>
              <button
                type="button"
                onClick={() => setShowOnCallModal(true)}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Unit On-call
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyWhatsApp}
            className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {copiedWa ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            Salin Ringkasan
          </button>
          <button
            type="button"
            onClick={() => exportPlanningToExcel(planDate, orders)}
            className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => exportPlanningToPdf(planDate, orders)}
            className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={handleCreateShareLink}
              className="px-3 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-md inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              Bagikan Link
            </button>
          )}
        </div>
      </div>

      {shareUrl && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-blue-900">
            Link Share Vendor (tanpa login):{' '}
            <a
              href={shareUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono underline font-medium"
            >
              {shareUrl}
            </a>
          </span>
          <button
            type="button"
            onClick={() => setShareUrl(null)}
            className="text-blue-700 hover:text-blue-900 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
        >
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Total Order Hari Ini</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {kpiStats.totalOrders}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Belum Dialokasi</p>
          <p className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
            {kpiStats.unallocated}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Unit Kontrak Dipakai</p>
          <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
            {kpiStats.contractUsed}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <p className="text-xs text-slate-500">Unit On-call Dipakai</p>
          <p className="text-xl font-bold text-blue-700 tabular-nums mt-0.5">
            {kpiStats.onCallUsed}
          </p>
        </div>
      </div>

      {selectedOrderForAssign && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900">
          <span>
            Order terpilih untuk dialokasikan:{' '}
            <strong>
              {selectedOrderForAssign.project} · {selectedOrderForAssign.destination} (
              {selectedOrderForAssign.colly} koli)
            </strong>{' '}
            — klik tombol <strong>Alokasi ke Unit Ini</strong> pada salah satu armada di kanan.
          </span>
          <button
            type="button"
            onClick={() => setSelectedOrderForAssign(null)}
            className="text-blue-700 underline cursor-pointer"
          >
            Batal Pilih
          </button>
        </div>
      )}

      {/* Split Planning Board */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Unallocated Orders */}
        <section
          aria-label="Order Belum Dialokasi"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">
                Order Belum Dialokasi ({unallocatedOrders.length})
              </h3>
            </div>
            <div className="flex gap-2">
              <input
                type="search"
                value={searchOrder}
                onChange={(e) => setSearchOrder(e.target.value)}
                placeholder="Cari tujuan, pickup, console..."
                className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
              />
              <select
                aria-label="Filter project order"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="">Semua Project</option>
                {master.customers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
            {unallocatedOrders.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Semua order pada tanggal {planDate} sudah dialokasikan.
              </div>
            ) : (
              unallocatedOrders.map((order) => {
                const isSelected = selectedOrderForAssign?.id === order.id;
                return (
                  <div
                    key={order.id}
                    draggable={canEdit}
                    onDragStart={() => setDragOrderId(order.id)}
                    onDragEnd={() => setDragOrderId(null)}
                    className={`p-3.5 transition-colors ${
                      isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold text-slate-900">
                            {order.project}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">
                            {order.pickup || '-'} → {order.destination}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-slate-800 tabular-nums">
                            {order.colly} koli
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Minta: {order.unitCharge || 'Bebas'}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-mono ${
                              order.deliveryDate && order.deliveryDate !== order.planDate
                                ? 'text-blue-700 font-semibold'
                                : ''
                            }`}
                          >
                            Kirim: {order.deliveryDate || order.planDate}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{order.remarks || 'Jam belum diatur'}</span>
                          {order.consoleGroup && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-700 font-medium">
                                {order.consoleGroup}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {canEdit && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Alokasi ${order.project} ${order.destination}`}
                          onClick={() => openAllocationModal(order)}
                          className="px-2.5 py-1 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded cursor-pointer"
                        >
                          Alokasi
                        </button>
                        <button
                          type="button"
                          aria-label={`Pilih ${order.project} ${order.destination} untuk unit`}
                          onClick={() =>
                            setSelectedOrderForAssign(isSelected ? null : order)
                          }
                          className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded cursor-pointer"
                        >
                          {isSelected ? 'Dipilih' : 'Pilih & Klik Unit'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Saran unit untuk ${order.project} ${order.destination}`}
                          onClick={() => handleOpenSuggest(order)}
                          className="px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          Saran Unit
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Fleet Units Split into Used & Available */}
        <div className="lg:col-span-7 space-y-4">
          {/* Header, Search & Type Filter */}
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Armada Hari Ini ({usedUnits.length + availableUnits.length})
                </h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  Terpakai: <strong className="text-slate-800">{usedUnits.length}</strong> · Tersedia:{' '}
                  <strong className="text-emerald-700">
                    {availableUnits.filter((u) => u.status === 'aktif').length}
                  </strong>
                  {availableUnits.some((u) => u.status === 'maintenance') &&
                    ` · Maintenance: ${availableUnits.filter((u) => u.status === 'maintenance').length}`}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    ['all', 'Semua'],
                    ['kontrak', 'Kontrak'],
                    ['oncall', 'On-call'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setUnitFilter(key)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                      unitFilter === key
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="planning-unit-search"
                type="search"
                value={unitSearch}
                onChange={(e) => setUnitSearch(e.target.value)}
                placeholder="Cari armada (nopol, vendor, tipe unit, driver, project/tujuan)..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Section 1: Armada Terpakai */}
          <section
            aria-label="Armada Terpakai"
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-blue-700" />
                <h4 className="text-sm font-semibold text-slate-900">
                  Armada Terpakai ({usedUnits.length})
                </h4>
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs text-slate-500">
                  Tarik / pilih order untuk tambah Rit atau Console
                </span>
                <button
                  id="toggle-used-units"
                  type="button"
                  aria-expanded={showUsedUnits}
                  onClick={() => setShowUsedUnits((prev) => !prev)}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {showUsedUnits ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      Sembunyikan
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      Tampilkan
                    </>
                  )}
                </button>
              </div>
            </div>

            {showUsedUnits &&
              (usedUnits.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {unitSearch.trim()
                    ? `Tidak ada armada terpakai yang cocok dengan "${unitSearch}".`
                    : `Belum ada armada yang terpakai pada tanggal ${planDate}.`}
                </div>
              ) : (
                <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
                {usedUnits.map((unit) => {
                  const isOnCall = unit.isOnCall || unit.vendorType === 'On-call';
                  const ritMap = ordersByUnit.get(unit.id);
                  const ritEntries = ritMap
                    ? Array.from(ritMap.entries()).sort((a, b) => a[0] - b[0])
                    : [];
                  const flatUnitOrders = ritEntries.flatMap(([, list]) => list);
                  const effectiveDriverName =
                    flatUnitOrders.find((o) => o.driverName)?.driverName ||
                    unit.driverName;
                  const effectiveDriverPhone =
                    flatUnitOrders.find((o) => o.driverPhone)?.driverPhone ||
                    unit.driverPhone;
                  const driverWaUrl = buildWhatsAppUrl(effectiveDriverPhone);

                  return (
                    <div
                      key={unit.id}
                      onDragOver={(e) => {
                        if (canEdit && dragOrderId) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (!canEdit || !dragOrderId) return;
                        const dropped = orders.find((o) => o.id === dragOrderId);
                        setDragOrderId(null);
                        if (dropped) openAllocationModal(dropped, unit);
                      }}
                      className="p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-sm text-slate-900">
                              {unit.nopol}
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                isOnCall ? 'text-blue-700' : 'text-slate-700'
                              }`}
                            >
                              [{isOnCall ? 'On-call' : 'Kontrak'}]
                            </span>
                            <span className="text-xs text-slate-500">
                              {unit.vendorName} · {unit.unitType}
                              {unit.allowAsGm ? ' / GM' : ''}
                              {unit.minKoli ? ` · Min ${unit.minKoli} koli` : ''}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                            <span>Driver: {effectiveDriverName || '-'}</span>
                            {driverWaUrl && (
                              <a
                                href={driverWaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Chat WhatsApp driver ${unit.nopol}`}
                                className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:text-emerald-800 hover:underline font-medium"
                              >
                                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                                WA: {effectiveDriverPhone}
                              </a>
                            )}
                          </div>
                        </div>

                        {canEdit && selectedOrderForAssign && (
                          <button
                            type="button"
                            disabled={unit.status === 'maintenance'}
                            onClick={() =>
                              openAllocationModal(selectedOrderForAssign, unit)
                            }
                            className="px-3 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded-md cursor-pointer"
                          >
                            Alokasi ke Unit Ini
                          </button>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        {ritEntries.map(([ritNum, tripOrders]) => {
                          const totalKoli = tripOrders.reduce(
                            (s, o) => s + o.colly,
                            0
                          );
                          const effectiveType = normalizeUnitType(
                            tripOrders[0].actualUnit || unit.unitType
                          );
                          const minCheck = validateMinimumKoli(
                            effectiveType,
                            unit.minKoli,
                            totalKoli
                          );
                          const overrideReason = tripOrders.find(
                            (o) => o.minKoliOverrideReason
                          )?.minKoliOverrideReason;

                          return (
                            <div
                              key={ritNum}
                              className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-semibold text-slate-900">
                                    Rit {ritNum}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="text-slate-700">
                                    Aktual: {effectiveType}
                                  </span>
                                  <span className="text-slate-400">·</span>
                                  <span className="text-slate-700">
                                    {tripOrders[0].status}
                                  </span>
                                </div>
                                <span className="font-mono font-bold tabular-nums text-slate-900">
                                  Total: {totalKoli} koli
                                </span>
                              </div>

                              {!minCheck.isValid && (
                                <div
                                  role="alert"
                                  className="p-2 rounded bg-red-50 border border-red-200 text-xs text-red-800 space-y-0.5"
                                >
                                  <div className="font-semibold flex items-center gap-1.5">
                                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                    {minCheck.warningMessage}
                                  </div>
                                  {overrideReason && (
                                    <p className="text-red-700">
                                      Alasan: {overrideReason}
                                    </p>
                                  )}
                                </div>
                              )}

                              <div className="divide-y divide-slate-200">
                                {tripOrders.map((o) => {
                                  const effectiveDeliv = o.deliveryDate || o.planDate;
                                  return (
                                    <div
                                      key={o.id}
                                      className="py-1.5 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="space-y-0.5">
                                        <div>
                                          <span className="font-semibold text-slate-900">
                                            {o.project}
                                          </span>{' '}
                                          <span className="text-slate-600">
                                            · {o.pickup || '-'} → {o.destination}
                                          </span>{' '}
                                          <span className="font-mono tabular-nums font-medium text-slate-800">
                                            ({o.colly} koli)
                                          </span>
                                          {o.consoleGroup && (
                                            <span className="ml-1.5 text-blue-700 font-medium">
                                              [{o.consoleGroup}]
                                            </span>
                                          )}
                                          {o.remarks && (
                                            <span className="ml-1.5 text-slate-500">
                                              · {o.remarks}
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                                          <span>Tgl Kirim:</span>
                                          {canEdit ? (
                                            <input
                                              type="date"
                                              aria-label={`Tanggal kirim alokasi ${o.project} ${o.destination}`}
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
                                              className={`px-1.5 py-0.5 text-[11px] font-mono border rounded ${
                                                effectiveDeliv !== o.planDate
                                                  ? 'border-blue-300 bg-blue-50 text-blue-800 font-semibold'
                                                  : 'border-slate-200 bg-white text-slate-700'
                                              }`}
                                            />
                                          ) : (
                                            <span
                                              className={`font-mono ${
                                                effectiveDeliv !== o.planDate
                                                  ? 'text-blue-700 font-semibold'
                                                  : ''
                                              }`}
                                            >
                                              {effectiveDeliv}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                      {canEdit && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await api.unallocateOrder(o.id);
                                            await onRefreshOrders();
                                          }}
                                          aria-label={`Lepas alokasi ${o.project} ${o.destination}`}
                                          className="text-slate-500 hover:text-red-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                        >
                                          <Undo2 className="w-3.5 h-3.5" />
                                          Lepas
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              ))}
          </section>

          {/* Section 2: Armada Tersedia */}
          <section
            aria-label="Armada Tersedia"
            className="bg-white border border-slate-200 rounded-lg overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-200 bg-emerald-50/40 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-emerald-700" />
                <h4 className="text-sm font-semibold text-slate-900">
                  Armada Tersedia ({availableUnits.length})
                </h4>
              </div>
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs text-slate-500">
                  Unit kosong siap dialokasikan
                </span>
                <button
                  id="toggle-available-units"
                  type="button"
                  aria-expanded={showAvailableUnits}
                  onClick={() => setShowAvailableUnits((prev) => !prev)}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {showAvailableUnits ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      Sembunyikan
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      Tampilkan
                    </>
                  )}
                </button>
              </div>
            </div>

            {showAvailableUnits &&
              (availableUnits.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {unitSearch.trim()
                    ? `Tidak ada armada tersedia yang cocok dengan "${unitSearch}".`
                    : 'Semua unit pada filter ini sudah terpakai.'}
                </div>
              ) : (
                <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto">
                {availableUnits.map((unit) => {
                  const isOnCall = unit.isOnCall || unit.vendorType === 'On-call';
                  const isMaint = unit.status === 'maintenance';
                  return (
                    <div
                      key={unit.id}
                      onDragOver={(e) => {
                        if (canEdit && dragOrderId && !isMaint) e.preventDefault();
                      }}
                      onDrop={() => {
                        if (!canEdit || !dragOrderId || isMaint) return;
                        const dropped = orders.find((o) => o.id === dragOrderId);
                        setDragOrderId(null);
                        if (dropped) openAllocationModal(dropped, unit);
                      }}
                      className={`p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2 ${
                        isMaint
                          ? 'bg-amber-50/40 border-amber-200 opacity-75'
                          : dragOrderId
                            ? 'bg-white border-blue-300 border-dashed hover:bg-blue-50/40'
                            : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-mono font-bold text-sm text-slate-900">
                            {unit.nopol}
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              isMaint
                                ? 'text-amber-700'
                                : isOnCall
                                  ? 'text-blue-700'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {isMaint
                              ? 'Maintenance'
                              : isOnCall
                                ? 'On-call'
                                : 'Kontrak'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          {unit.vendorName} · <strong className="text-slate-800">{unit.unitType}</strong>
                          {unit.allowAsGm ? ' / GM' : ''}
                          {unit.minKoli ? ` · Min ${unit.minKoli} koli` : ''}
                        </p>
                        <div className="text-xs text-slate-500 mt-0.5 space-y-0.5">
                          <p>Driver: {unit.driverName || '-'}</p>
                          {buildWhatsAppUrl(unit.driverPhone) && (
                            <a
                              href={buildWhatsAppUrl(unit.driverPhone) || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Chat WhatsApp driver ${unit.nopol}`}
                              className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:text-emerald-800 hover:underline font-medium"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              {unit.driverPhone}
                            </a>
                          )}
                        </div>
                      </div>

                      {canEdit && selectedOrderForAssign && (
                        <button
                          type="button"
                          disabled={isMaint}
                          onClick={() =>
                            openAllocationModal(selectedOrderForAssign, unit)
                          }
                          className="w-full py-1.5 px-2.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 disabled:opacity-40 text-white rounded cursor-pointer"
                        >
                          Alokasi ke Unit Ini
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              ))}
          </section>
        </div>
      </div>

      {/* Allocation Modal */}
      {allocModalOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Alokasi Order ke Armada"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmAllocation}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Alokasi Order: {allocModalOrder.project}
                </h3>
                <p className="text-xs text-slate-500">
                  {allocModalOrder.pickup || '-'} → {allocModalOrder.destination} ·{' '}
                  <span className="font-mono tabular-nums font-semibold">
                    {allocModalOrder.colly} koli
                  </span>{' '}
                  · Permintaan: {allocModalOrder.unitCharge || 'Bebas'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllocModalOrder(null)}
                aria-label="Tutup dialog alokasi"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="alloc-unit-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Pilih Unit Armada
                </label>
                <select
                  id="alloc-unit-select"
                  value={allocUnitId}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setAllocUnitId(id);
                    const u = master.units.find((item) => item.id === id);
                    if (u) {
                      setAllocActualUnit(
                        allocModalOrder.unitCharge === 'GM' && u.allowAsGm
                          ? 'GM'
                          : u.unitType
                      );
                      setAllocDriver(u.driverName);
                      setAllocDriverPhone(u.driverPhone || '');
                      setAllocStatus(
                        u.isOnCall || u.vendorType === 'On-call'
                          ? 'On-call'
                          : 'Contract'
                      );
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {master.units
                    .filter((u) => u.status === 'aktif')
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.nopol} — {u.vendorName} ({u.unitType}
                        {u.allowAsGm ? '/GM' : ''}) [
                        {u.isOnCall || u.vendorType === 'On-call'
                          ? 'On-call'
                          : 'Kontrak'}
                        ]
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="alloc-rit-select"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Rit ke-
                </label>
                <select
                  id="alloc-rit-select"
                  value={allocRit}
                  onChange={(e) => setAllocRit(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {[1, 2, 3, 4].map((r) => (
                    <option key={r} value={r}>
                      Rit {r}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tipe Aktual Trip
                </label>
                <select
                  value={allocActualUnit}
                  onChange={(e) => setAllocActualUnit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {master.unitTypes.map((t) => (
                    <option key={t.id} value={t.code}>
                      {t.code}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Status Trip
                </label>
                <select
                  value={allocStatus}
                  onChange={(e) => setAllocStatus(e.target.value as TripStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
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
                  Grup Console (multi-drop)
                </label>
                <input
                  value={allocConsole}
                  onChange={(e) => setAllocConsole(e.target.value.toUpperCase())}
                  placeholder="Kosong atau CONSOLE 1..6"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jam Muat (REMARKS)
                </label>
                <input
                  value={allocRemarks}
                  onChange={(e) => setAllocRemarks(e.target.value)}
                  placeholder="Jam 08:00"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label
                  htmlFor="alloc-delivery-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Tanggal Kirim
                </label>
                <input
                  id="alloc-delivery-date"
                  type="date"
                  required
                  value={allocDeliveryDate}
                  onChange={(e) => setAllocDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Driver
                </label>
                <input
                  value={allocDriver}
                  onChange={(e) => setAllocDriver(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label
                  htmlFor="alloc-driver-phone"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  No. HP / WA Driver
                </label>
                <input
                  id="alloc-driver-phone"
                  type="tel"
                  value={allocDriverPhone}
                  onChange={(e) => setAllocDriverPhone(e.target.value)}
                  placeholder="08123456789"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
            </div>

            {/* Live Conflict Check */}
            {allocValidation?.conflict.hasConflict && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium"
              >
                Bentrok Jadwal: {allocValidation.conflict.reason}
              </div>
            )}

            {/* Live Customer Rule Warnings */}
            {allocValidation?.customerCheck.hasWarning && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Peringatan Aturan Customer:</p>
                {allocValidation.customerCheck.messages.map((m, i) => (
                  <p key={i}>• {m}</p>
                ))}
              </div>
            )}

            {/* Live Minimum Koli Warning */}
            {allocValidation && !allocValidation.minCheck.isValid && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-300 text-xs text-red-900 space-y-2.5"
              >
                <div className="font-semibold flex items-center gap-1.5 text-red-800">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {allocValidation.minCheck.warningMessage}
                </div>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allocMinConfirmed}
                    onChange={(e) => setAllocMinConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Saya mengonfirmasi tetap melanjutkan alokasi di bawah minimum koli.
                  </span>
                </label>
                <div>
                  <label className="block font-medium mb-1">
                    Alasan Wajib (tersimpan &amp; tampil di laporan):
                  </label>
                  <input
                    required
                    value={allocMinReason}
                    onChange={(e) => setAllocMinReason(e.target.value)}
                    placeholder="Contoh: Pengiriman mendesak buka toko pagi"
                    className="w-full px-2.5 py-1.5 bg-white border border-red-300 rounded text-slate-900"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAllocModalOrder(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  submittingAlloc || Boolean(allocValidation?.conflict.hasConflict)
                }
                className="px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-md cursor-pointer"
              >
                {submittingAlloc ? 'Menyimpan...' : 'Simpan Alokasi'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Saran Unit Modal */}
      {suggestOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Saran Unit Armada"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Saran Unit untuk {suggestOrder.project}
                </h3>
                <p className="text-xs text-slate-500">
                  {suggestOrder.destination} · {suggestOrder.colly} koli · Minta:{' '}
                  {suggestOrder.unitCharge || 'Bebas'} (Rit {suggestOrder.rit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSuggestOrder(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {suggestions.length === 0 ? (
              <p className="text-xs text-slate-600 py-4">
                Semua unit kontrak penuh atau tidak cocok di Rit ini. Tambahkan unit On-call baru.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-80 overflow-y-auto">
                {suggestions.map((s) => (
                  <div
                    key={s.unit.id}
                    className="p-3 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center gap-2">
                        <Truck className="w-3.5 h-3.5 text-slate-500" />
                        <span className="font-mono font-bold text-slate-900">
                          {s.unit.nopol}
                        </span>
                        <span className="font-medium text-blue-700">
                          [{s.isContract ? 'Kontrak' : 'On-call'}]
                        </span>
                        <span className="text-slate-600">
                          {s.unit.vendorName} · {s.suggestedActualType}
                        </span>
                      </div>
                      <p className="text-slate-500">{s.reasons.join(' · ')}</p>
                      {s.warnings.length > 0 && (
                        <p className="text-amber-700">{s.warnings.join(' · ')}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const ord = suggestOrder;
                        setSuggestOrder(null);
                        openAllocationModal(ord, s.unit, s.suggestedActualType);
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-md shrink-0 cursor-pointer"
                    >
                      Pilih
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Quick On-call Unit Modal */}
      {showOnCallModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Tambah Unit On-call"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCreateOnCallUnit}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Tambah Unit On-call Cepat
              </h3>
              <button
                type="button"
                onClick={() => setShowOnCallModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Vendor On-call
              </label>
              <select
                value={ocVendorId}
                onChange={(e) => setOcVendorId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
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
                value={ocUnitType}
                onChange={(e) => setOcUnitType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {master.unitTypes.map((t) => (
                  <option key={t.id} value={t.code}>
                    {t.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nopol (opsional — dibuat otomatis jika kosong)
              </label>
              <input
                value={ocNopol}
                onChange={(e) => setOcNopol(e.target.value)}
                placeholder="B1234XYZ"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nama Driver (opsional)
              </label>
              <input
                value={ocDriver}
                onChange={(e) => setOcDriver(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label
                htmlFor="oc-driver-phone"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                No. HP / WA Driver (opsional)
              </label>
              <input
                id="oc-driver-phone"
                type="tel"
                value={ocDriverPhone}
                onChange={(e) => setOcDriverPhone(e.target.value)}
                placeholder="08123456789"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowOnCallModal(false)}
                className="px-4 py-2 text-xs font-medium bg-slate-100 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md cursor-pointer"
              >
                Simpan Unit On-call
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Copy Plan Modal */}
      {showCopyModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Duplikat Plan Harian"
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCopyPlan}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Salin Planning ke Tanggal {planDate}
              </h3>
              <button
                type="button"
                onClick={() => setShowCopyModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Salin order dan alokasi unit dari tanggal sebelumnya untuk pola pengiriman yang berulang.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Sumber
              </label>
              <input
                type="date"
                required
                value={copySourceDate}
                onChange={(e) => setCopySourceDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCopyModal(false)}
                className="px-4 py-2 text-xs font-medium bg-slate-100 rounded-md cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md cursor-pointer"
              >
                Salin Plan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
