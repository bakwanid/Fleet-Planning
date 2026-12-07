import { normalizeNopol } from './fleetRules';
import type { FleetUnit, TripStatus } from '../types/fleet';

export const MAX_MULTIDROP_STOPS = 20;

export interface ManualDestinationResult {
  destination: string;
  dropCount: number;
  error: string | null;
}

export interface UnitAutofillFields {
  nopol: string;
  vendorName: string;
  actualUnit: string;
  driverName: string;
  driverPhone: string;
  status: TripStatus;
}

export function clampMultidropCount(rawCount: number | string): number {
  const parsed = typeof rawCount === 'number' ? rawCount : Number(rawCount);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(MAX_MULTIDROP_STOPS, Math.floor(parsed));
}

export function resizeMultidropDestinations(
  current: string[],
  nextCount: number | string
): string[] {
  const target = clampMultidropCount(nextCount);
  if (target === 0) return [];
  return Array.from({ length: target }, (_, idx) => current[idx] ?? '');
}

export function buildManualDestination(
  mainDestination: string,
  multidropDestinations: string[],
  multidropCount: number
): ManualDestinationResult {
  const count = clampMultidropCount(multidropCount);
  const main = mainDestination.trim();

  if (count === 0) {
    if (!main) {
      return {
        destination: '',
        dropCount: 1,
        error: 'Tujuan (Destination) wajib diisi.',
      };
    }
    return {
      destination: main,
      dropCount: 1,
      error: null,
    };
  }

  const stops = Array.from({ length: count }, (_, idx) =>
    (multidropDestinations[idx] ?? '').trim()
  );

  if (stops.some((stop) => !stop)) {
    return {
      destination: '',
      dropCount: count,
      error: `Lengkapi seluruh ${count} kolom tujuan multidrop terlebih dahulu.`,
    };
  }

  const joinedStops = stops.join(' / ');
  const destination = main ? `${main} (${joinedStops})` : joinedStops;

  return {
    destination,
    dropCount: count,
    error: null,
  };
}

export function formatMultidropNote(
  existingNoted: string,
  dropCount: number
): string {
  const clean = existingNoted.trim();
  if (dropCount <= 1) return clean;
  if (/multidrop/i.test(clean)) return clean;
  const tag = `Multidrop ${dropCount} titik`;
  return clean ? `${clean} · ${tag}` : tag;
}

export function findUnitByNopolInput(
  rawNopol: string,
  units: FleetUnit[]
): FleetUnit | null {
  const norm = normalizeNopol(rawNopol);
  if (!norm) return null;
  return units.find((u) => normalizeNopol(u.nopol) === norm) ?? null;
}

export function findUnitByDriverInput(
  rawDriver: string,
  units: FleetUnit[],
  allowUniquePartial = false
): FleetUnit | null {
  const q = rawDriver.trim().toLowerCase();
  if (q.length < 2) return null;

  const exactMatches = units.filter(
    (u) => u.driverName.trim().toLowerCase() === q
  );
  if (exactMatches.length > 0) {
    return exactMatches.find((u) => u.status === 'aktif') ?? exactMatches[0];
  }

  if (allowUniquePartial && q.length >= 3) {
    const prefixMatches = units.filter((u) =>
      u.driverName.trim().toLowerCase().startsWith(q)
    );
    if (prefixMatches.length === 1) return prefixMatches[0];

    const partialMatches = units.filter((u) =>
      u.driverName.trim().toLowerCase().includes(q)
    );
    if (partialMatches.length === 1) return partialMatches[0];
  }

  return null;
}

export function searchUnitSuggestions(
  query: string,
  units: FleetUnit[],
  mode: 'nopol' | 'driver',
  limit = 8
): FleetUnit[] {
  const q = query.trim().toLowerCase();
  const qNopol = normalizeNopol(query);

  const sorted = [...units].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'aktif' ? -1 : 1;
    return a.nopol.localeCompare(b.nopol);
  });

  const filtered = sorted.filter((u) => {
    if (mode === 'driver' && !u.driverName.trim()) {
      return Boolean(q && normalizeNopol(u.nopol).includes(qNopol));
    }
    if (!q) return true;
    const matchNopol = qNopol
      ? normalizeNopol(u.nopol).includes(qNopol)
      : false;
    const matchDriver = u.driverName.toLowerCase().includes(q);
    const matchVendor = (u.vendorName || '').toLowerCase().includes(q);
    const matchType = u.unitType.toLowerCase().includes(q);
    return mode === 'nopol'
      ? matchNopol || matchDriver || matchVendor || matchType
      : matchDriver || matchNopol;
  });

  return filtered.slice(0, limit);
}

export function extractUnitAutofillFields(unit: FleetUnit): UnitAutofillFields {
  const isOnCall = Boolean(unit.isOnCall || unit.vendorType === 'On-call');
  return {
    nopol: unit.nopol,
    vendorName: unit.vendorName || '',
    actualUnit: unit.unitType,
    driverName: unit.driverName || '',
    driverPhone: unit.driverPhone || '',
    status: isOnCall ? 'On-call' : 'Contract',
  };
}
