import {
  normalizeNopol,
  normalizeUnitType,
  normalizeVendor,
} from './fleetRules.ts';
import type { MasterDataBundle } from '../types/fleet.ts';

export interface TemplateVendorItem {
  rowIndex: number;
  name: string;
  type: 'Kontrak' | 'On-call';
  isActive: boolean;
  notes: string;
  aliases: string[];
}

export interface TemplateUnitTypeItem {
  rowIndex: number;
  code: string;
  description: string;
  defaultMinKoli: number | null;
  aliases: string[];
}

export interface TemplateUnitItem {
  rowIndex: number;
  nopol: string;
  vendorName: string;
  unitType: string;
  driverName: string;
  driverPhone: string;
  minKoli: number | null;
  allowAsGm: boolean;
  isOnCall: boolean;
  status: 'aktif' | 'maintenance';
  notes: string;
}

export interface TemplateCustomerItem {
  rowIndex: number;
  name: string;
  defaultPickup: string;
  routes: string[];
  allowedUnitTypes: string[];
  forbiddenUnitTypes: string[];
  priorityVendor: string;
  defaultLoadingTime: string;
  notes: string;
}

export interface MasterTemplateProblemRow {
  sheetName: string;
  rowIndex: number;
  identifier: string;
  issues: string[];
}

export interface ParsedMasterTemplateResult {
  vendors: TemplateVendorItem[];
  unitTypes: TemplateUnitTypeItem[];
  units: TemplateUnitItem[];
  customers: TemplateCustomerItem[];
  problemRows: MasterTemplateProblemRow[];
}

export interface MasterSheetInput {
  name: string;
  rows: Record<string, unknown>[];
}

function getField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const target = cand.trim().toLowerCase().replace(/[\s_]+/g, '');
    for (const [key, val] of entries) {
      const normKey = key.trim().toLowerCase().replace(/[\s_]+/g, '');
      if (normKey === target) {
        return String(val ?? '').trim();
      }
    }
  }
  return '';
}

function parseBooleanFlag(raw: string, defaultVal: boolean): boolean {
  const clean = raw.trim().toLowerCase();
  if (!clean) return defaultVal;
  if (['ya', 'yes', 'y', 'true', '1', 'aktif', 'boleh'].includes(clean)) return true;
  if (['tidak', 'no', 'n', 'false', '0', 'nonaktif'].includes(clean)) return false;
  return defaultVal;
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseOptionalInt(raw: string): { value: number | null; valid: boolean } {
  const clean = raw.trim();
  if (!clean || clean === '-') return { value: null, valid: true };
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
    return { value: null, valid: false };
  }
  return { value: num, valid: true };
}

type SheetKind = 'vendors' | 'unitTypes' | 'units' | 'customers' | null;

function detectSheetKind(sheetName: string, rows: Record<string, unknown>[]): SheetKind {
  const normName = sheetName.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (normName === 'vendor' || normName === 'vendors') return 'vendors';
  if (normName === 'tipeunit' || normName === 'unittype' || normName === 'unittypes') {
    return 'unitTypes';
  }
  if (
    normName === 'unitarmada' ||
    normName === 'unit' ||
    normName === 'units' ||
    normName === 'armada'
  ) {
    return 'units';
  }
  if (
    normName === 'aturancustomer' ||
    normName === 'customer' ||
    normName === 'customers' ||
    normName === 'project'
  ) {
    return 'customers';
  }

  // Fallback: auto-detect by header columns on first non-empty row
  const sample = rows[0];
  if (!sample) return null;
  const headers = new Set(
    Object.keys(sample).map((k) => k.trim().toLowerCase().replace(/[\s_]+/g, ''))
  );
  if (headers.has('nopol')) return 'units';
  if (headers.has('namavendor') || (headers.has('vendor') && headers.has('tipe'))) {
    return 'vendors';
  }
  if (headers.has('kodetipe') || headers.has('defaultminkoli')) return 'unitTypes';
  if (headers.has('project') || headers.has('pickupdefault')) return 'customers';
  return null;
}

function isCompletelyBlankRow(row: Record<string, unknown>): boolean {
  return Object.values(row).every((v) => String(v ?? '').trim() === '');
}

export function parseMasterTemplateWorkbook(
  sheets: MasterSheetInput[],
  existingMaster: Pick<MasterDataBundle, 'vendors' | 'vendorAliases' | 'unitTypes' | 'unitTypeAliases'>
): ParsedMasterTemplateResult {
  const vendors: TemplateVendorItem[] = [];
  const unitTypes: TemplateUnitTypeItem[] = [];
  const units: TemplateUnitItem[] = [];
  const customers: TemplateCustomerItem[] = [];
  const problemRows: MasterTemplateProblemRow[] = [];

  // Track aliases + codes accumulated across template sheets so Unit Armada can validate against them
  const combinedUnitTypeAliases = [...existingMaster.unitTypeAliases];
  const knownUnitTypeCodes = new Set(existingMaster.unitTypes.map((t) => t.code.toUpperCase()));

  // First pass: collect unitTypes & vendors so Unit Armada & Customer rules can normalize cleanly
  const classified = sheets.map((s) => ({
    ...s,
    kind: detectSheetKind(s.name, s.rows),
  }));

  for (const sheet of classified) {
    if (sheet.kind !== 'unitTypes') continue;
    sheet.rows.forEach((row, idx) => {
      if (isCompletelyBlankRow(row)) return;
      const rowIndex = idx + 2;
      const code = getField(row, ['KODE_TIPE', 'KODE', 'CODE', 'TIPE_UNIT']).toUpperCase();
      const description = getField(row, ['KETERANGAN', 'DESCRIPTION', 'DESKRIPSI']);
      const minParsed = parseOptionalInt(
        getField(row, ['DEFAULT_MIN_KOLI', 'MIN_KOLI', 'DEFAULT_MIN'])
      );
      const aliases = parseCommaList(getField(row, ['ALIAS', 'ALIASES'])).map((a) =>
        a.toUpperCase()
      );

      const issues: string[] = [];
      if (!code) issues.push('KODE_TIPE wajib diisi');
      if (!minParsed.valid) issues.push('DEFAULT_MIN_KOLI harus berupa bilangan bulat >= 0');

      if (issues.length > 0) {
        problemRows.push({
          sheetName: sheet.name,
          rowIndex,
          identifier: code || '(kosong)',
          issues,
        });
        return;
      }

      knownUnitTypeCodes.add(code);
      aliases.forEach((a, i) => {
        combinedUnitTypeAliases.push({ id: -1000 - i, alias: a, unitTypeCode: code });
      });

      unitTypes.push({
        rowIndex,
        code,
        description,
        defaultMinKoli: minParsed.value,
        aliases,
      });
    });
  }

  const combinedVendors = [...existingMaster.vendors];
  const combinedVendorAliases = [...existingMaster.vendorAliases];

  for (const sheet of classified) {
    if (sheet.kind !== 'vendors') continue;
    sheet.rows.forEach((row, idx) => {
      if (isCompletelyBlankRow(row)) return;
      const rowIndex = idx + 2;
      const name = getField(row, ['NAMA_VENDOR', 'VENDOR', 'NAME', 'NAMA']);
      const rawType = getField(row, ['TIPE', 'TYPE']).toLowerCase();
      const type: 'Kontrak' | 'On-call' =
        rawType === 'on-call' || rawType === 'oncall' ? 'On-call' : 'Kontrak';
      const isActive = parseBooleanFlag(getField(row, ['AKTIF', 'ACTIVE', 'STATUS']), true);
      const notes = getField(row, ['CATATAN', 'NOTES']);
      const aliases = parseCommaList(getField(row, ['ALIAS', 'ALIASES'])).map((a) =>
        a.toUpperCase()
      );

      if (!name) {
        problemRows.push({
          sheetName: sheet.name,
          rowIndex,
          identifier: '(kosong)',
          issues: ['NAMA_VENDOR wajib diisi'],
        });
        return;
      }

      const virtualId = -1000 - vendors.length;
      if (!combinedVendors.some((v) => v.name.toLowerCase() === name.toLowerCase())) {
        combinedVendors.push({
          id: virtualId,
          name,
          type,
          isActive,
          notes,
        });
      }
      aliases.forEach((a, i) => {
        combinedVendorAliases.push({
          id: -2000 - i,
          alias: a,
          vendorId: virtualId,
          vendorName: name,
        });
      });

      vendors.push({
        rowIndex,
        name,
        type,
        isActive,
        notes,
        aliases,
      });
    });
  }

  for (const sheet of classified) {
    if (sheet.kind !== 'units') continue;
    sheet.rows.forEach((row, idx) => {
      if (isCompletelyBlankRow(row)) return;
      const rowIndex = idx + 2;
      const rawNopol = getField(row, ['NOPOL', 'NO_POL', 'PLAT']);
      const nopol = normalizeNopol(rawNopol);
      const rawVendor = getField(row, ['VENDOR', 'NAMA_VENDOR', 'ALLOCATION']);
      const normalizedVendor = normalizeVendor(
        rawVendor,
        combinedVendors,
        combinedVendorAliases
      );
      const rawUnitType = getField(row, ['TIPE_UNIT', 'UNIT_TYPE', 'TIPE', 'UNIT']);
      const unitType = normalizeUnitType(rawUnitType, combinedUnitTypeAliases);
      const driverName = getField(row, ['NAMA_DRIVER', 'DRIVER', 'DRIVER_NAME']);
      const driverPhone = getField(row, ['NO_HP_WA', 'NO_HP', 'DRIVER_PHONE', 'HP', 'WA']);
      const minParsed = parseOptionalInt(getField(row, ['MIN_KOLI', 'MINIMUM_KOLI']));
      const allowAsGm = parseBooleanFlag(getField(row, ['BOLEH_GM', 'ALLOW_AS_GM', 'GM']), false);
      const rawOnCall = getField(row, ['ON_CALL', 'IS_ON_CALL', 'ONCALL']);
      const matchedVendor = normalizedVendor.vendorId !== null
        ? combinedVendors.find((v) => v.id === normalizedVendor.vendorId)
        : combinedVendors.find(
            (v) =>
              v.name.toLowerCase() ===
              (normalizedVendor.vendorName || rawVendor).toLowerCase()
          );
      const isOnCall = rawOnCall
        ? parseBooleanFlag(rawOnCall, false)
        : matchedVendor?.type === 'On-call';
      const rawStatus = getField(row, ['STATUS']).toLowerCase();
      const status: 'aktif' | 'maintenance' =
        rawStatus === 'maintenance' ? 'maintenance' : 'aktif';
      const notes = getField(row, ['CATATAN', 'NOTES']);

      const issues: string[] = [];
      if (!nopol) issues.push('NOPOL wajib diisi');
      if (!rawVendor) {
        issues.push('VENDOR wajib diisi');
      } else if (!matchedVendor) {
        issues.push(`Vendor "${rawVendor}" belum terdaftar di master/sheet Vendor`);
      }
      if (!unitType) {
        issues.push('TIPE_UNIT wajib diisi');
      } else if (knownUnitTypeCodes.size > 0 && !knownUnitTypeCodes.has(unitType)) {
        issues.push(`Tipe unit "${unitType}" belum terdaftar di master/sheet Tipe Unit`);
      }
      if (!minParsed.valid) issues.push('MIN_KOLI harus berupa bilangan bulat >= 0');

      if (issues.length > 0) {
        problemRows.push({
          sheetName: sheet.name,
          rowIndex,
          identifier: nopol || rawNopol || '(kosong)',
          issues,
        });
        return;
      }

      units.push({
        rowIndex,
        nopol,
        vendorName: matchedVendor!.name,
        unitType,
        driverName,
        driverPhone,
        minKoli: minParsed.value,
        allowAsGm,
        isOnCall,
        status,
        notes,
      });
    });
  }

  for (const sheet of classified) {
    if (sheet.kind !== 'customers') continue;
    sheet.rows.forEach((row, idx) => {
      if (isCompletelyBlankRow(row)) return;
      const rowIndex = idx + 2;
      const name = getField(row, ['PROJECT', 'CUSTOMER', 'NAMA_PROJECT']).toUpperCase();
      const defaultPickup = getField(row, ['PICKUP_DEFAULT', 'DEFAULT_PICKUP', 'PICKUP']);
      const routes = parseCommaList(getField(row, ['RUTE', 'ROUTES']));
      const allowedUnitTypes = parseCommaList(
        getField(row, ['UNIT_DIIZINKAN', 'ALLOWED_UNIT_TYPES', 'ALLOWED'])
      ).map((u) => normalizeUnitType(u, combinedUnitTypeAliases));
      const forbiddenUnitTypes = parseCommaList(
        getField(row, ['UNIT_DILARANG', 'FORBIDDEN_UNIT_TYPES', 'FORBIDDEN'])
      ).map((u) => normalizeUnitType(u, combinedUnitTypeAliases));
      const rawPriority = getField(row, ['VENDOR_PRIORITAS', 'PRIORITY_VENDOR']);
      const priorityVendor = rawPriority
        ? normalizeVendor(rawPriority, combinedVendors, combinedVendorAliases).vendorName
        : '';
      const defaultLoadingTime = getField(row, ['JAM_MUAT_DEFAULT', 'DEFAULT_LOADING_TIME', 'JAM_MUAT']);
      const notes = getField(row, ['CATATAN', 'NOTES']);

      if (!name) {
        problemRows.push({
          sheetName: sheet.name,
          rowIndex,
          identifier: '(kosong)',
          issues: ['PROJECT wajib diisi'],
        });
        return;
      }

      customers.push({
        rowIndex,
        name,
        defaultPickup,
        routes,
        allowedUnitTypes,
        forbiddenUnitTypes,
        priorityVendor,
        defaultLoadingTime,
        notes,
      });
    });
  }

  return { vendors, unitTypes, units, customers, problemRows };
}

export function buildMasterTemplateSheets(
  mode: 'blank' | 'current',
  master?: MasterDataBundle
): {
  vendors: Record<string, unknown>[];
  unitTypes: Record<string, unknown>[];
  units: Record<string, unknown>[];
  customers: Record<string, unknown>[];
} {
  if (mode === 'current' && master) {
    const vendorAliasesByVendorId = new Map<number, string[]>();
    for (const a of master.vendorAliases) {
      const arr = vendorAliasesByVendorId.get(a.vendorId) || [];
      arr.push(a.alias);
      vendorAliasesByVendorId.set(a.vendorId, arr);
    }

    const typeAliasesByCode = new Map<string, string[]>();
    for (const a of master.unitTypeAliases) {
      const arr = typeAliasesByCode.get(a.unitTypeCode) || [];
      arr.push(a.alias);
      typeAliasesByCode.set(a.unitTypeCode, arr);
    }

    return {
      vendors:
        master.vendors.length > 0
          ? master.vendors.map((v) => ({
              NAMA_VENDOR: v.name,
              TIPE: v.type,
              AKTIF: v.isActive ? 'Ya' : 'Tidak',
              CATATAN: v.notes,
              ALIAS: (vendorAliasesByVendorId.get(v.id) || []).join(', '),
            }))
          : [
              {
                NAMA_VENDOR: 'Contoh Vendor',
                TIPE: 'Kontrak',
                AKTIF: 'Ya',
                CATATAN: '',
                ALIAS: '',
              },
            ],
      unitTypes:
        master.unitTypes.length > 0
          ? master.unitTypes.map((t) => ({
              KODE_TIPE: t.code,
              KETERANGAN: t.description,
              DEFAULT_MIN_KOLI: t.defaultMinKoli ?? '',
              ALIAS: (typeAliasesByCode.get(t.code) || []).join(', '),
            }))
          : [
              {
                KODE_TIPE: 'CDE',
                KETERANGAN: 'Colt Diesel Engkel',
                DEFAULT_MIN_KOLI: '',
                ALIAS: 'CDE BAK',
              },
            ],
      units:
        master.units.length > 0
          ? master.units.map((u) => ({
              NOPOL: u.nopol,
              VENDOR: u.vendorName,
              TIPE_UNIT: u.unitType,
              NAMA_DRIVER: u.driverName,
              NO_HP_WA: u.driverPhone || '',
              MIN_KOLI: u.minKoli ?? '',
              BOLEH_GM: u.allowAsGm ? 'Ya' : 'Tidak',
              ON_CALL: u.isOnCall ? 'Ya' : 'Tidak',
              STATUS: u.status,
              CATATAN: u.notes,
            }))
          : [
              {
                NOPOL: 'B9734TXS',
                VENDOR: 'Aulia',
                TIPE_UNIT: 'CDE',
                NAMA_DRIVER: 'Hendra Wijaya',
                NO_HP_WA: '081234567890',
                MIN_KOLI: '',
                BOLEH_GM: 'Tidak',
                ON_CALL: 'Tidak',
                STATUS: 'aktif',
                CATATAN: '',
              },
            ],
      customers:
        master.customers.length > 0
          ? master.customers.map((c) => ({
              PROJECT: c.name,
              PICKUP_DEFAULT: c.defaultPickup,
              RUTE: c.routes.join(', '),
              UNIT_DIIZINKAN: c.allowedUnitTypes.join(', '),
              UNIT_DILARANG: c.forbiddenUnitTypes.join(', '),
              VENDOR_PRIORITAS: c.priorityVendor,
              JAM_MUAT_DEFAULT: c.defaultLoadingTime,
              CATATAN: c.notes,
            }))
          : [
              {
                PROJECT: 'NIKE',
                PICKUP_DEFAULT: 'F14',
                RUTE: 'Jakarta, Tangerang, Bandung',
                UNIT_DIIZINKAN: 'CDE, E-LT, E-BV',
                UNIT_DILARANG: '',
                VENDOR_PRIORITAS: 'Aulia',
                JAM_MUAT_DEFAULT: 'Jam 08:00',
                CATATAN: '',
              },
            ],
    };
  }

  return {
    vendors: [
      {
        NAMA_VENDOR: 'Aulia',
        TIPE: 'Kontrak',
        AKTIF: 'Ya',
        CATATAN: 'Vendor kontrak utama',
        ALIAS: '',
      },
      {
        NAMA_VENDOR: 'AB Cargo',
        TIPE: 'Kontrak',
        AKTIF: 'Ya',
        CATATAN: 'Vendor khusus WB',
        ALIAS: 'AB, AB CARGO',
      },
      {
        NAMA_VENDOR: 'NTA',
        TIPE: 'On-call',
        AKTIF: 'Ya',
        CATATAN: 'Vendor on-call',
        ALIAS: '',
      },
    ],
    unitTypes: [
      {
        KODE_TIPE: 'CDE',
        KETERANGAN: 'Colt Diesel Engkel',
        DEFAULT_MIN_KOLI: '',
        ALIAS: 'CDE BAK',
      },
      {
        KODE_TIPE: 'E-LT',
        KETERANGAN: 'Engkel Long Box',
        DEFAULT_MIN_KOLI: 50,
        ALIAS: 'eLT, ELT',
      },
      {
        KODE_TIPE: 'E-BV',
        KETERANGAN: 'Engkel Blind Van',
        DEFAULT_MIN_KOLI: 30,
        ALIAS: 'eBV, EBV',
      },
    ],
    units: [
      {
        NOPOL: 'B9734TXS',
        VENDOR: 'Aulia',
        TIPE_UNIT: 'CDE',
        NAMA_DRIVER: 'Hendra Wijaya',
        NO_HP_WA: '081234567890',
        MIN_KOLI: '',
        BOLEH_GM: 'Tidak',
        ON_CALL: 'Tidak',
        STATUS: 'aktif',
        CATATAN: 'CDE standar Aulia',
      },
      {
        NOPOL: 'B9106BMV',
        VENDOR: 'Aulia',
        TIPE_UNIT: 'E-LT',
        NAMA_DRIVER: 'Agus Santoso',
        NO_HP_WA: '081345678901',
        MIN_KOLI: 50,
        BOLEH_GM: 'Tidak',
        ON_CALL: 'Tidak',
        STATUS: 'aktif',
        CATATAN: 'Minimum 50 koli',
      },
    ],
    customers: [
      {
        PROJECT: 'NIKE',
        PICKUP_DEFAULT: 'F14',
        RUTE: 'Jakarta, Tangerang, Bandung',
        UNIT_DIIZINKAN: 'CDE, E-LT, E-BV, WB',
        UNIT_DILARANG: '',
        VENDOR_PRIORITAS: 'Aulia',
        JAM_MUAT_DEFAULT: 'Jam 08:00',
        CATATAN: 'Aturan project NIKE',
      },
    ],
  };
}
