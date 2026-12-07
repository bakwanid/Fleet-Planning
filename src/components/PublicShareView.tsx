import React, { useEffect, useState } from 'react';
import { Copy, Check, Truck, MessageCircle } from 'lucide-react';
import { api } from '../lib/api';
import { buildWhatsAppUrl, formatWhatsAppSummary } from '../lib/fleetRules';
import type { FleetOrder } from '../types/fleet';

interface PublicShareViewProps {
  token: string;
}

export const PublicShareView: React.FC<PublicShareViewProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [planDate, setPlanDate] = useState('');
  const [orders, setOrders] = useState<FleetOrder[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getPublicShare(token)
      .then((res) => {
        if (!active) return;
        setPlanDate(res.planDate);
        setOrders(res.orders);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Tautan planning tidak tersedia.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleCopySummary = async () => {
    const text = formatWhatsAppSummary(planDate, orders);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-sm text-slate-600">Memuat jadwal armada...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center">
          <h1 className="text-lg font-semibold text-slate-900 mb-2">
            Tautan Tidak Ditemukan
          </h1>
          <p className="text-sm text-slate-600">{error}</p>
        </div>
      </div>
    );
  }

  const totalKoli = orders.reduce((s, o) => s + o.colly, 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-700 text-white flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                Jadwal Armada Harian · {planDate}
              </h1>
              <p className="text-xs text-slate-500">
                Tampilan Read-Only Vendor · {orders.length} Pengiriman ·{' '}
                <span className="tabular-nums">{totalKoli} Koli</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopySummary}
            className="px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Ringkasan Disalin' : 'Salin Ringkasan WA'}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-8 pb-12">
        {orders.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-500">
            Belum ada unit yang dialokasikan untuk tanggal {planDate}.
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-3 px-3 whitespace-nowrap">Tgl Kirim</th>
                    <th className="py-3 px-3 whitespace-nowrap">Rit</th>
                    <th className="py-3 px-3 whitespace-nowrap">Jam Muat</th>
                    <th className="py-3 px-3 whitespace-nowrap">Nopol</th>
                    <th className="py-3 px-3 whitespace-nowrap">Unit</th>
                    <th className="py-3 px-3 whitespace-nowrap">Driver</th>
                    <th className="py-3 px-3 whitespace-nowrap">Vendor</th>
                    <th className="py-3 px-3 whitespace-nowrap">Project</th>
                    <th className="py-3 px-3 whitespace-nowrap">Pickup</th>
                    <th className="py-3 px-3 whitespace-nowrap">Tujuan</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">Koli</th>
                    <th className="py-3 px-3 whitespace-nowrap">Status</th>
                    <th className="py-3 px-3 whitespace-nowrap">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {orders.map((o) => {
                    const noteParts = Array.from(
                      new Set(
                        [o.consoleGroup, o.noted, o.minKoliOverrideReason]
                          .map((s) => s.trim())
                          .filter(Boolean)
                      )
                    );
                    const waUrl = buildWhatsAppUrl(o.driverPhone);
                    return (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                          {o.deliveryDate || o.planDate}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums font-medium whitespace-nowrap">
                          Rit {o.rit}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                          {o.remarks || '-'}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {o.nopol || '-'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {o.actualUnit || o.unitCharge || '-'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div>{o.driverName || '-'}</div>
                          {o.driverPhone && (
                            waUrl ? (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-700 hover:text-emerald-900 hover:underline mt-0.5"
                              >
                                <MessageCircle className="w-3 h-3 shrink-0" />
                                {o.driverPhone}
                              </a>
                            ) : (
                              <span className="text-[11px] font-mono text-slate-500">
                                {o.driverPhone}
                              </span>
                            )
                          )}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {o.vendorName || '-'}
                        </td>
                        <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                          {o.project}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {o.pickup || '-'}
                        </td>
                        <td className="py-2.5 px-3">{o.destination}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                          {o.colly}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">{o.status}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {noteParts.join(' · ') || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
