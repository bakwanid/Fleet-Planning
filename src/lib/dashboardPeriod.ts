import { normalizeUnitType } from './fleetRules';
import type { FleetOrder } from '../types/fleet';

export type DashboardPeriodMode = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type PeriodBreakdownGranularity = 'daily' | 'weekly' | 'monthly';

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export interface PeriodComputationResult {
  mode: DashboardPeriodMode;
  startDate: string;
  endDate: string;
  label: string;
  fileSuffix: string;
  breakdownGranularity: PeriodBreakdownGranularity;
  breakdownTitle: string;
}

export interface DashboardExportFilters {
  month?: string;
  project?: string;
  vendor?: string;
  unitType?: string;
  status?: string;
}

export interface PeriodBreakdownRow {
  periodKey: string;
  periodLabel: string;
  orderCount: number;
  allocatedCount: number;
  unallocatedCount: number;
  ritCount: number;
  contractTripCount: number;
  onCallTripCount: number;
  totalKoli: number;
}

export function parseIsoDateParts(
  iso: string
): { year: number; month: number; day: number } | null {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function formatUtcIsoDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function getMonthLastDay(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function getMondaySundayRange(isoDate: string): {
  startDate: string;
  endDate: string;
  isoWeek: string;
} {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return { startDate: isoDate, endDate: isoDate, isoWeek: isoDate };
  }
  const dayMs = Date.UTC(parts.year, parts.month - 1, parts.day);
  const dow = new Date(dayMs).getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  const mondayMs = dayMs + diffToMonday * 86400000;
  const sundayMs = mondayMs + 6 * 86400000;

  // ISO 8601 week number: Thursday in the same week determines ISO year
  const thursday = new Date(mondayMs + 3 * 86400000);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Dow = jan4.getUTCDay() === 0 ? 7 : jan4.getUTCDay();
  const week1MondayMs = jan4.getTime() - (jan4Dow - 1) * 86400000;
  const weekNumber = Math.floor((mondayMs - week1MondayMs) / (7 * 86400000)) + 1;

  return {
    startDate: formatUtcIsoDate(mondayMs),
    endDate: formatUtcIsoDate(sundayMs),
    isoWeek: `${isoYear}-W${String(weekNumber).padStart(2, '0')}`,
  };
}

export function getDaysDiffInclusive(startDate: string, endDate: string): number {
  const s = parseIsoDateParts(startDate);
  const e = parseIsoDateParts(endDate);
  if (!s || !e) return 1;
  const sMs = Date.UTC(s.year, s.month - 1, s.day);
  const eMs = Date.UTC(e.year, e.month - 1, e.day);
  const diff = Math.round((eMs - sMs) / 86400000) + 1;
  return diff > 0 ? diff : 1;
}

export function computeDashboardPeriodRange(
  mode: DashboardPeriodMode,
  params: {
    dailyDate: string;
    weeklyDate: string;
    year: number;
    monthNum: number; // 1..12
    customStart: string;
    customEnd: string;
  }
): PeriodComputationResult {
  if (mode === 'daily') {
    const d = params.dailyDate;
    return {
      mode,
      startDate: d,
      endDate: d,
      label: `Harian — ${d}`,
      fileSuffix: `Harian-${d}`,
      breakdownGranularity: 'daily',
      breakdownTitle: 'Rekap Harian',
    };
  }

  if (mode === 'weekly') {
    const { startDate, endDate, isoWeek } = getMondaySundayRange(params.weeklyDate);
    return {
      mode,
      startDate,
      endDate,
      label: `Mingguan — ${isoWeek} (${startDate} s/d ${endDate})`,
      fileSuffix: `Mingguan-${isoWeek}`,
      breakdownGranularity: 'daily',
      breakdownTitle: 'Rekap Harian dalam Minggu Terpilih',
    };
  }

  if (mode === 'monthly') {
    const safeYear = Math.max(2000, Math.min(2100, Math.floor(params.year)));
    const safeMonth = Math.max(1, Math.min(12, Math.floor(params.monthNum)));
    const mm = String(safeMonth).padStart(2, '0');
    const lastDay = String(getMonthLastDay(safeYear, safeMonth)).padStart(2, '0');
    const startDate = `${safeYear}-${mm}-01`;
    const endDate = `${safeYear}-${mm}-${lastDay}`;
    const monthName = INDONESIAN_MONTHS[safeMonth - 1];
    return {
      mode,
      startDate,
      endDate,
      label: `Bulanan — ${monthName} ${safeYear}`,
      fileSuffix: `Bulanan-${safeYear}-${mm}`,
      breakdownGranularity: 'weekly',
      breakdownTitle: 'Rekap Per Minggu',
    };
  }

  if (mode === 'yearly') {
    const safeYear = Math.max(2000, Math.min(2100, Math.floor(params.year)));
    const startDate = `${safeYear}-01-01`;
    const endDate = `${safeYear}-12-31`;
    return {
      mode,
      startDate,
      endDate,
      label: `Tahunan — ${safeYear}`,
      fileSuffix: `Tahunan-${safeYear}`,
      breakdownGranularity: 'monthly',
      breakdownTitle: 'Rekap Per Bulan',
    };
  }

  const startDate = params.customStart;
  const endDate =
    params.customEnd && params.customStart && params.customEnd < params.customStart
      ? params.customStart
      : params.customEnd;
  const days = getDaysDiffInclusive(startDate, endDate);
  const breakdownGranularity: PeriodBreakdownGranularity =
    days <= 14 ? 'daily' : days <= 120 ? 'weekly' : 'monthly';
  const breakdownTitle =
    breakdownGranularity === 'daily'
      ? 'Rekap Per Hari'
      : breakdownGranularity === 'weekly'
        ? 'Rekap Per Minggu'
        : 'Rekap Per Bulan';

  return {
    mode: 'custom',
    startDate,
    endDate,
    label: `Rentang Kustom — ${startDate || '-'} s/d ${endDate || '-'}`,
    fileSuffix: `Kustom-${startDate || 'all'}_${endDate || 'all'}`,
    breakdownGranularity,
    breakdownTitle,
  };
}

export function getOrderMonthLabel(o: Pick<FleetOrder, 'planDate' | 'monthLabel'>): string {
  if (o.monthLabel?.trim()) return o.monthLabel.trim();
  const d = new Date(`${o.planDate}T00:00:00Z`);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleString('id-ID', { month: 'long', timeZone: 'UTC' });
  }
  return o.planDate.slice(0, 7);
}

export function filterOrdersForDashboardExport(
  orders: FleetOrder[],
  filters: DashboardExportFilters
): FleetOrder[] {
  return orders.filter((o) => {
    if (filters.month && getOrderMonthLabel(o) !== filters.month) return false;
    if (filters.project && o.project !== filters.project) return false;
    if (filters.vendor && o.vendorName !== filters.vendor) return false;
    if (
      filters.unitType &&
      normalizeUnitType(o.actualUnit || o.unitCharge) !== filters.unitType
    ) {
      return false;
    }
    if (filters.status && o.status !== filters.status) return false;
    return true;
  });
}

function getPeriodKeyAndLabel(
  planDate: string,
  granularity: PeriodBreakdownGranularity
): { key: string; label: string } {
  if (granularity === 'daily') {
    return { key: planDate, label: planDate };
  }
  if (granularity === 'weekly') {
    const { startDate, endDate, isoWeek } = getMondaySundayRange(planDate);
    return {
      key: isoWeek,
      label: `${isoWeek} (${startDate} s/d ${endDate})`,
    };
  }
  const parts = parseIsoDateParts(planDate);
  if (!parts) {
    const fallback = planDate.slice(0, 7);
    return { key: fallback, label: fallback };
  }
  const mm = String(parts.month).padStart(2, '0');
  const monthName = INDONESIAN_MONTHS[parts.month - 1];
  return {
    key: `${parts.year}-${mm}`,
    label: `${monthName} ${parts.year}`,
  };
}

export function buildPeriodBreakdown(
  orders: FleetOrder[],
  granularity: PeriodBreakdownGranularity
): PeriodBreakdownRow[] {
  const bucketMap = new Map<
    string,
    {
      label: string;
      orders: FleetOrder[];
    }
  >();

  for (const o of orders) {
    const { key, label } = getPeriodKeyAndLabel(o.planDate, granularity);
    const existing = bucketMap.get(key);
    if (existing) {
      existing.orders.push(o);
    } else {
      bucketMap.set(key, { label, orders: [o] });
    }
  }

  return Array.from(bucketMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([periodKey, bucket]) => {
      let allocatedCount = 0;
      let totalKoli = 0;
      const tripHeads = new Map<string, FleetOrder>();

      for (const o of bucket.orders) {
        totalKoli += o.colly;
        if (o.allocatedUnitId || o.nopol) {
          allocatedCount += 1;
          const tripKey = `${o.planDate}|${o.nopol || o.allocatedUnitId}|${o.rit}`;
          if (!tripHeads.has(tripKey)) {
            tripHeads.set(tripKey, o);
          }
        }
      }

      let contractTripCount = 0;
      let onCallTripCount = 0;
      for (const head of tripHeads.values()) {
        if (head.status === 'On-call') onCallTripCount += 1;
        else if (head.status === 'Contract') contractTripCount += 1;
      }

      return {
        periodKey,
        periodLabel: bucket.label,
        orderCount: bucket.orders.length,
        allocatedCount,
        unallocatedCount: bucket.orders.length - allocatedCount,
        ritCount: tripHeads.size,
        contractTripCount,
        onCallTripCount,
        totalKoli,
      };
    });
}

export function formatUtilizationPercent(daysUsed: number, daysAvailable: number): string {
  if (!daysAvailable || daysAvailable <= 0) return '0.0%';
  return `${((daysUsed / daysAvailable) * 100).toFixed(1)}%`;
}
