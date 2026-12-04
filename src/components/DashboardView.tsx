import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../lib/api';
import {
  buildPeriodBreakdown,
  computeDashboardPeriodRange,
  filterOrdersForDashboardExport,
  formatUtilizationPercent,
  INDONESIAN_MONTHS,
  parseIsoDateParts,
  type DashboardPeriodMode,
} from '../lib/dashboardPeriod';
import {
  exportDashboardToExcel,
  exportDashboardToPdf,
} from '../lib/exportUtils';
import {
  getMonthEndIsoDate,
  getMonthStartIsoDate,
  getTodayLocalIsoDate,
} from '../lib/fleetRules';
import type { FleetOrder, MasterDataBundle } from '../types/fleet';
import type { DashboardSummary } from '../db/repository';
import { ProjectPieChart } from './ProjectPieChart';

interface DashboardViewProps {
  master: MasterDataBundle;
  defaultDate: string;
}

const PERIOD_MODE_OPTIONS: Array<{ id: DashboardPeriodMode; label: string }> = [
  { id: 'daily', label: 'Per Hari' },
  { id: 'weekly', label: 'Per Minggu' },
  { id: 'monthly', label: 'Per Bulan' },
  { id: 'yearly', label: 'Per Tahun' },
  { id: 'custom', label: 'Kustom' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  master,
  defaultDate,
}) => {
  const initialDate = defaultDate || getTodayLocalIsoDate();
  const initialParts = parseIsoDateParts(initialDate);
  const initialYear = initialParts?.year ?? new Date().getFullYear();
  const initialMonth = initialParts?.month ?? new Date().getMonth() + 1;

  const [periodMode, setPeriodMode] = useState<DashboardPeriodMode>('monthly');
  const [dailyDate, setDailyDate] = useState(initialDate);
  const [weeklyDate, setWeeklyDate] = useState(initialDate);
  const [periodYear, setPeriodYear] = useState(initialYear);
  const [periodMonth, setPeriodMonth] = useState(initialMonth);
  const [customStart, setCustomStart] = useState(() => getMonthStartIsoDate(initialDate));
  const [customEnd, setCustomEnd] = useState(() => getMonthEndIsoDate(initialDate));

  const [month, setMonth] = useState('');
  const [project, setProject] = useState('');
  const [vendor, setVendor] = useState('');
  const [unitType, setUnitType] = useState('');
  const [status, setStatus] = useState('');

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [rangeOrders, setRangeOrders] = useState<FleetOrder[]>([]);

  const yearOptions = useMemo(() => {
    const baseYear = new Date().getFullYear();
    const minY = Math.min(baseYear - 3, initialYear - 2);
    const maxY = Math.max(baseYear + 1, initialYear + 1);
    const list: number[] = [];
    for (let y = minY; y <= maxY; y += 1) {
      list.push(y);
    }
    return list;
  }, [initialYear]);

  const periodRange = useMemo(
    () =>
      computeDashboardPeriodRange(periodMode, {
        dailyDate,
        weeklyDate,
        year: periodYear,
        monthNum: periodMonth,
        customStart,
        customEnd,
      }),
    [periodMode, dailyDate, weeklyDate, periodYear, periodMonth, customStart, customEnd]
  );

  const { startDate, endDate } = periodRange;

  const handleSelectPeriodMode = (nextMode: DashboardPeriodMode) => {
    if (nextMode === 'custom') {
      setCustomStart(startDate);
      setCustomEnd(endDate);
    }
    setMonth('');
    setPeriodMode(nextMode);
  };

  const handleManualStartChange = (val: string) => {
    setCustomStart(val);
    if (!customEnd || customEnd < val) {
      setCustomEnd(val);
    }
    setMonth('');
    setPeriodMode('custom');
  };

  const handleManualEndChange = (val: string) => {
    if (!customStart) setCustomStart(startDate);
    setCustomEnd(val);
    setMonth('');
    setPeriodMode('custom');
  };

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryRes, ordersRes] = await Promise.all([
        api.getDashboard({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          month: month || undefined,
          project: project || undefined,
          vendor: vendor || undefined,
          unitType: unitType || undefined,
          status: status || undefined,
        }),
        api.getOrders({
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
      ]);
      setData(summaryRes);
      setRangeOrders(ordersRes);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat dashboard utilisasi.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, month, project, vendor, unitType, status]);

  const filteredOrders = useMemo(
    () =>
      filterOrdersForDashboardExport(rangeOrders, {
        month: month || undefined,
        project: project || undefined,
        vendor: vendor || undefined,
        unitType: unitType || undefined,
        status: status || undefined,
      }),
    [rangeOrders, month, project, vendor, unitType, status]
  );

  const breakdownRows = useMemo(
    () => buildPeriodBreakdown(filteredOrders, periodRange.breakdownGranularity),
    [filteredOrders, periodRange.breakdownGranularity]
  );

  const handleExport = async (format: 'excel' | 'pdf') => {
    if (!data) return;
    setExporting(format);
    setError(null);
    try {
      const exportParams = {
        summary: data,
        orders: filteredOrders,
        startDate,
        endDate,
        periodLabel: periodRange.label,
        fileSuffix: periodRange.fileSuffix,
        breakdownGranularity: periodRange.breakdownGranularity,
        breakdownTitle: periodRange.breakdownTitle,
        filters: {
          month: month || undefined,
          project: project || undefined,
          vendor: vendor || undefined,
          unitType: unitType || undefined,
          status: status || undefined,
        },
      };
      if (format === 'excel') {
        exportDashboardToExcel(exportParams);
      } else {
        exportDashboardToPdf(exportParams);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : `Gagal mengekspor laporan ${format.toUpperCase()}.`
      );
    } finally {
      setExporting(null);
    }
  };

  const totalOnCallTrips =
    data?.onCallByVendor.reduce((s, v) => s + v.tripCount, 0) ?? 0;
  const totalContractRits =
    data?.contractUnits.reduce((s, u) => s + u.ritCount, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Dashboard Utilisasi &amp; Audit Muatan
          </h2>
          <p className="text-sm text-slate-500">
            Pantau dan export utilisasi armada per hari, minggu, bulan, tahun, atau rentang kustom.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="dash-export-excel"
            type="button"
            disabled={loading || exporting !== null || !data}
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {exporting === 'excel' ? 'Mengekspor Excel...' : 'Export Excel (.xlsx)'}
          </button>
          <button
            id="dash-export-pdf"
            type="button"
            disabled={loading || exporting !== null || !data}
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <FileText className="w-4 h-4" />
            {exporting === 'pdf' ? 'Mengekspor PDF...' : 'Export PDF'}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 mr-1">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              Periode Export:
            </span>
            <div
              role="tablist"
              aria-label="Pilih periode laporan"
              className="flex flex-wrap gap-1.5"
            >
              {PERIOD_MODE_OPTIONS.map((opt) => {
                const active = periodMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    id={`dash-period-${opt.id}`}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectPeriodMode(opt.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {periodMode === 'daily' && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="dash-daily-date"
                  className="text-xs font-medium text-slate-600"
                >
                  Tanggal:
                </label>
                <input
                  id="dash-daily-date"
                  type="date"
                  value={dailyDate}
                  onChange={(e) => {
                    setDailyDate(e.target.value);
                    setMonth('');
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
              </div>
            )}

            {periodMode === 'weekly' && (
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="dash-weekly-date"
                  className="text-xs font-medium text-slate-600"
                >
                  Pilih Hari dalam Minggu:
                </label>
                <input
                  id="dash-weekly-date"
                  type="date"
                  value={weeklyDate}
                  onChange={(e) => {
                    setWeeklyDate(e.target.value);
                    setMonth('');
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                />
                <span className="text-xs font-mono text-slate-600 bg-slate-100 px-2 py-1 rounded border border-slate-200">
                  {startDate} s/d {endDate}
                </span>
              </div>
            )}

            {periodMode === 'monthly' && (
              <div className="flex flex-wrap items-center gap-2">
                <label
                  htmlFor="dash-period-month"
                  className="text-xs font-medium text-slate-600"
                >
                  Bulan:
                </label>
                <select
                  id="dash-period-month"
                  value={periodMonth}
                  onChange={(e) => {
                    setPeriodMonth(Number(e.target.value));
                    setMonth('');
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {INDONESIAN_MONTHS.map((name, idx) => (
                    <option key={name} value={idx + 1}>
                      {name}
                    </option>
                  ))}
                </select>
                <label
                  htmlFor="dash-period-year"
                  className="text-xs font-medium text-slate-600"
                >
                  Tahun:
                </label>
                <select
                  id="dash-period-year"
                  value={periodYear}
                  onChange={(e) => {
                    setPeriodYear(Number(e.target.value));
                    setMonth('');
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {periodMode === 'yearly' && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="dash-period-year"
                  className="text-xs font-medium text-slate-600"
                >
                  Tahun Laporan:
                </label>
                <select
                  id="dash-period-year"
                  value={periodYear}
                  onChange={(e) => {
                    setPeriodYear(Number(e.target.value));
                    setMonth('');
                  }}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {periodMode === 'custom' && (
              <span className="text-xs text-slate-500">
                Atur rentang pada kolom Dari Tanggal &amp; Sampai Tanggal di bawah.
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div>
            <label
              htmlFor="dash-month"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Label Bulan
            </label>
            <select
              id="dash-month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Bulan</option>
              {(data?.availableMonths ?? []).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="dash-start"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Dari Tanggal
            </label>
            <input
              id="dash-start"
              type="date"
              value={startDate}
              onChange={(e) => handleManualStartChange(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label
              htmlFor="dash-end"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Sampai Tanggal
            </label>
            <input
              id="dash-end"
              type="date"
              value={endDate}
              onChange={(e) => handleManualEndChange(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label
              htmlFor="dash-project"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Project
            </label>
            <select
              id="dash-project"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Project</option>
              {master.customers.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="dash-vendor"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Vendor (Allocation)
            </label>
            <select
              id="dash-vendor"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Vendor</option>
              {master.vendors.map((v) => (
                <option key={v.id} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="dash-unit-type"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Tipe Unit (Actual)
            </label>
            <select
              id="dash-unit-type"
              value={unitType}
              onChange={(e) => setUnitType(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Tipe</option>
              {master.unitTypes.map((t) => (
                <option key={t.id} value={t.code}>
                  {t.code}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="dash-status"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Status Trip
            </label>
            <select
              id="dash-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">Semua Status</option>
              <option value="Contract">Contract</option>
              <option value="On-call">On-call</option>
              <option value="Dedicated">Dedicated</option>
              <option value="DSV">DSV</option>
              <option value="Reroute">Reroute</option>
            </select>
          </div>
        </div>

        <div
          id="dash-active-period-banner"
          className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2"
        >
          <span>
            Periode Aktif: <strong className="text-slate-900">{periodRange.label}</strong>
          </span>
          <span className="font-mono tabular-nums text-slate-700">
            {filteredOrders.length} order terfilter
          </span>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-sm text-slate-500">
          Memuat metrik utilisasi...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Rit Unit Kontrak</p>
              <p className="text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {totalContractRits}
              </p>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                Periode {data.totalDaysAvailable} hari
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Unit Kontrak Menganggur</p>
              <p className="text-2xl font-bold text-amber-700 tabular-nums mt-1">
                {data.idleContractUnits.length}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                Dari {data.contractUnits.length} unit kontrak
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Trip On-call</p>
              <p className="text-2xl font-bold text-blue-700 tabular-nums mt-1">
                {totalOnCallTrips}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                {data.onCallByVendor.length} vendor aktif
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Trip di Bawah Min Koli</p>
              <p className="text-2xl font-bold text-red-700 tabular-nums mt-1">
                {data.underMinimumTrips.length}
              </p>
              <p className="text-xs text-slate-400 mt-0.5">
                E-BV (&lt;30) &amp; E-LT (&lt;50)
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                {periodRange.breakdownTitle}
              </h3>
              <span className="text-xs text-slate-500">
                Otomatis disertakan di sheet &quot;Rekap Periodik&quot; Excel &amp; PDF
              </span>
            </div>
            {breakdownRows.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                Belum ada order pada periode dan filter yang dipilih.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-2.5 px-4">Periode</th>
                      <th className="py-2.5 px-4 text-right">Total Order</th>
                      <th className="py-2.5 px-4 text-right">Teralokasi</th>
                      <th className="py-2.5 px-4 text-right">Total Rit</th>
                      <th className="py-2.5 px-4 text-right">Kontrak</th>
                      <th className="py-2.5 px-4 text-right">On-Call</th>
                      <th className="py-2.5 px-4 text-right">Total Koli</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {breakdownRows.map((row) => (
                      <tr key={row.periodKey} className="hover:bg-slate-50">
                        <td className="py-2 px-4 font-medium text-slate-900">
                          {row.periodLabel}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {row.orderCount}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {row.allocatedCount}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {row.ritCount}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {row.contractTripCount}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums text-blue-700">
                          {row.onCallTripCount}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums font-medium">
                          {row.totalKoli}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <ProjectPieChart
            slices={data.projectAllocation}
            activeProject={project}
            onSelectProject={setProject}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Utilisasi Unit Kontrak
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-2.5 px-4">Nopol</th>
                      <th className="py-2.5 px-4">Vendor</th>
                      <th className="py-2.5 px-4">Tipe</th>
                      <th className="py-2.5 px-4 text-right">Hari Pakai / Tersedia</th>
                      <th className="py-2.5 px-4 text-right">Utilisasi</th>
                      <th className="py-2.5 px-4 text-right">Rit</th>
                      <th className="py-2.5 px-4 text-right">Total Koli</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.contractUnits.map((u) => (
                      <tr key={u.unitId} className="hover:bg-slate-50">
                        <td className="py-2 px-4 font-mono font-semibold text-slate-900">
                          {u.nopol}
                        </td>
                        <td className="py-2 px-4">{u.vendorName}</td>
                        <td className="py-2 px-4">{u.unitType}</td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {u.daysUsed} / {u.daysAvailable}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatUtilizationPercent(u.daysUsed, u.daysAvailable)}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {u.ritCount}
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums font-medium">
                          {u.totalKoli}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Unit Kontrak Menganggur ({data.idleContractUnits.length})
                  </h3>
                </div>
                {data.idleContractUnits.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">
                    Semua unit kontrak terpakai pada rentang filter ini.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 max-h-60 overflow-y-auto">
                    {data.idleContractUnits.map((u) => (
                      <div
                        key={u.unitId}
                        className="px-4 py-2 flex items-center justify-between text-xs"
                      >
                        <span className="font-mono font-semibold text-slate-900">
                          {u.nopol}
                        </span>
                        <span className="text-slate-600">
                          {u.vendorName} · {u.unitType} ·{' '}
                          <span
                            className={
                              u.status === 'aktif'
                                ? 'text-emerald-700'
                                : 'text-amber-700'
                            }
                          >
                            {u.status}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Frekuensi On-call per Vendor &amp; Project
                  </h3>
                </div>
                <div className="p-4 space-y-4 text-xs">
                  <div>
                    <p className="font-medium text-slate-700 mb-2">Per Vendor</p>
                    {data.onCallByVendor.length === 0 ? (
                      <p className="text-slate-400">Belum ada trip on-call.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {data.onCallByVendor.map((v) => (
                          <div
                            key={v.vendorName}
                            className="flex justify-between py-1 border-b border-slate-100"
                          >
                            <span className="font-medium text-slate-800">
                              {v.vendorName}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {v.tripCount} trip · {v.totalKoli} koli
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="font-medium text-slate-700 mb-2">Per Project</p>
                    {data.onCallByProject.length === 0 ? (
                      <p className="text-slate-400">Belum ada trip on-call.</p>
                    ) : (
                      <div className="space-y-1.5">
                        {data.onCallByProject.map((p) => (
                          <div
                            key={p.project}
                            className="flex justify-between py-1 border-b border-slate-100"
                          >
                            <span className="font-medium text-slate-800">
                              {p.project}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              {p.tripCount} trip · {p.totalKoli} koli
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Trip Tidak Memenuhi Minimum Koli (E-BV &lt; 30 / E-LT &lt; 50)
              </h3>
            </div>
            {data.underMinimumTrips.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                Tidak ada trip E-BV atau E-LT di bawah minimum koli pada rentang ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-2.5 px-4">Tanggal</th>
                      <th className="py-2.5 px-4">Nopol</th>
                      <th className="py-2.5 px-4">Tipe</th>
                      <th className="py-2.5 px-4">Vendor</th>
                      <th className="py-2.5 px-4">Project</th>
                      <th className="py-2.5 px-4 text-right">Koli / Min</th>
                      <th className="py-2.5 px-4">Alasan Planner</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.underMinimumTrips.map((item, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono tabular-nums">
                          {item.planDate}
                        </td>
                        <td className="py-2.5 px-4 font-mono font-semibold">
                          {item.nopol} (Rit {item.rit})
                        </td>
                        <td className="py-2.5 px-4">{item.unitType}</td>
                        <td className="py-2.5 px-4">{item.vendorName}</td>
                        <td className="py-2.5 px-4">{item.projects}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-700 font-semibold">
                          {item.totalKoli} / {item.minRequired}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700">
                          {item.reason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
