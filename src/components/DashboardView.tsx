import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import {
  getMonthEndIsoDate,
  getMonthStartIsoDate,
  getTodayLocalIsoDate,
} from '../lib/fleetRules';
import type { MasterDataBundle } from '../types/fleet';
import type { DashboardSummary } from '../db/repository';
import { ProjectPieChart } from './ProjectPieChart';

interface DashboardViewProps {
  master: MasterDataBundle;
  defaultDate: string;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  master,
  defaultDate,
}) => {
  const initialDate = defaultDate || getTodayLocalIsoDate();
  const [month, setMonth] = useState('');
  const [startDate, setStartDate] = useState(() => getMonthStartIsoDate(initialDate));
  const [endDate, setEndDate] = useState(() => getMonthEndIsoDate(initialDate));
  const [project, setProject] = useState('');
  const [vendor, setVendor] = useState('');
  const [unitType, setUnitType] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardSummary | null>(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getDashboard({
        startDate,
        endDate,
        month: month || undefined,
        project: project || undefined,
        vendor: vendor || undefined,
        unitType: unitType || undefined,
        status: status || undefined,
      });
      setData(res);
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

  const totalOnCallTrips =
    data?.onCallByVendor.reduce((s, v) => s + v.tripCount, 0) ?? 0;
  const totalContractRits =
    data?.contractUnits.reduce((s, u) => s + u.ritCount, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Dashboard Utilisasi &amp; Audit Muatan
          </h2>
          <p className="text-sm text-slate-500">
            Pantau utilisasi unit kontrak, armada menganggur, frekuensi trip on-call, dan pelanggaran minimum koli.
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div>
          <label
            htmlFor="dash-month"
            className="block text-xs font-medium text-slate-600 mb-1"
          >
            Bulan (Month)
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
            onChange={(e) => setStartDate(e.target.value)}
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
            onChange={(e) => setEndDate(e.target.value)}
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
