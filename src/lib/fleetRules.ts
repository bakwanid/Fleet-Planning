import type {
  CustomerRule,
  FleetOrder,
  FleetUnit,
  TripStatus,
  UnitTypeAlias,
  Vendor,
  VendorAlias,
} from '../types/fleet';

export function normalizeNopol(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .replace(/[\s\u200B-\u200D\uFEFF\u00A0\-_]+/g, '')
    .toUpperCase()
    .trim();
}

export function normalizePhoneForWhatsApp(
  raw: string | number | null | undefined
): string {
  if (raw === null || raw === undefined) return '';
  const digits = String(raw).replace(/\D+/g, '');
  if (digits.length < 7) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function buildWhatsAppUrl(
  rawPhone: string | number | null | undefined,
  message?: string
): string | null {
  const normalized = normalizePhoneForWhatsApp(rawPhone);
  if (!normalized) return null;
  const base = `https://wa.me/${normalized}`;
  if (message && message.trim()) {
    return `${base}?text=${encodeURIComponent(message.trim())}`;
  }
  return base;
}

export function normalizeUnitType(
  raw: string | null | undefined,
  aliases: Pick<UnitTypeAlias, 'alias' | 'unitTypeCode'>[] = []
): string {
  if (!raw) return '';
  const cleaned = String(raw).trim().replace(/\s+/g, ' ');
  const compact = cleaned.replace(/[\s\-_]+/g, '').toUpperCase();

  for (const item of aliases) {
    const aliasClean = item.alias.trim().toUpperCase();
    const aliasCompact = aliasClean.replace(/[\s\-_]+/g, '');
    if (cleaned.toUpperCase() === aliasClean || compact === aliasCompact) {
      return item.unitTypeCode;
    }
  }

  // Built-in defaults if alias list is empty or partial
  if (compact === 'ELT') return 'E-LT';
  if (compact === 'EBV') return 'E-BV';
  if (compact === 'CDEBAK' || compact === 'CDEBOX') return 'CDE';
  if (compact === 'CDDLONG' || compact === 'CDDL') return 'CDDL';
  if (compact === 'CDELONG' || compact === 'CDEL') return 'CDEL';
  if (compact === 'WINGBOX' || compact === 'WB') return 'WB';
  if (compact === 'GRANDMAX' || compact === 'GRANMAX' || compact === 'GM') return 'GM';
  return cleaned.toUpperCase();
}

export function normalizeVendor(
  raw: string | null | undefined,
  vendors: Pick<Vendor, 'id' | 'name'>[],
  vendorAliases: Pick<VendorAlias, 'alias' | 'vendorId'>[]
): { vendorId: number | null; vendorName: string } {
  if (!raw) return { vendorId: null, vendorName: '' };
  const cleaned = String(raw).trim().replace(/\s+/g, ' ');
  const upper = cleaned.toUpperCase();

  const aliasMatch = vendorAliases.find(
    (a) => a.alias.trim().toUpperCase() === upper
  );
  if (aliasMatch) {
    const v = vendors.find((ven) => ven.id === aliasMatch.vendorId);
    if (v) return { vendorId: v.id, vendorName: v.name };
  }

  const directMatch = vendors.find(
    (v) => v.name.trim().toUpperCase() === upper
  );
  if (directMatch) return { vendorId: directMatch.id, vendorName: directMatch.name };

  return { vendorId: null, vendorName: cleaned };
}

export function parseStatusAndRit(
  rawStatus: string | null | undefined,
  rawRit?: string | number | null
): { status: TripStatus; rit: number } {
  const s = String(rawStatus ?? '').trim().toUpperCase();
  let rit = Number(rawRit);
  if (!Number.isFinite(rit) || rit < 1) {
    const ritMatch = s.match(/RIT\s*(\d+)/i);
    rit = ritMatch ? Math.max(1, parseInt(ritMatch[1], 10)) : 1;
  } else {
    rit = Math.floor(rit);
  }

  let status: TripStatus = 'Contract';
  if (s.includes('ON-CALL') || s.includes('ON CALL') || s.includes('ONCALL')) {
    status = 'On-call';
  } else if (s.includes('DEDICATED')) {
    status = 'Dedicated';
  } else if (s.includes('DSV')) {
    status = 'DSV';
  } else if (s.includes('REROUTE') || s.includes('RE-ROUTE')) {
    status = 'Reroute';
  } else if (s.includes('CONTRACT') || s.includes('KONTRAK')) {
    status = 'Contract';
  }

  return { status, rit };
}

export function extractConsoleGroup(noted: string | null | undefined): string {
  if (!noted) return '';
  const match = String(noted).match(/CONSOLE\s*\d+/i);
  if (!match) return '';
  return match[0].replace(/\s+/g, ' ').toUpperCase().trim();
}

export function parseFlexibleDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel serial date (epoch 1899-12-30)
    const utcDays = Math.floor(raw - 25569);
    const utcMs = utcDays * 86400 * 1000;
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Fallback JS date parse for strings like "2026-11-17T..." or "17 Nov 2026"
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

export function buildDuplicateKey(
  planDate: string,
  project: string,
  pickup: string,
  destination: string,
  nopol: string
): string {
  return [
    planDate.trim(),
    project.trim().toUpperCase(),
    pickup.trim().toUpperCase(),
    destination.trim().toUpperCase(),
    normalizeNopol(nopol),
  ].join('|');
}

export interface MinimumKoliValidation {
  isValid: boolean;
  minRequired: number | null;
  totalKoli: number;
  deficit: number;
  warningMessage: string | null;
}

export function validateMinimumKoli(
  unitType: string,
  unitMinKoli: number | null | undefined,
  totalKoli: number
): MinimumKoliValidation {
  const normalizedType = normalizeUnitType(unitType);
  let minReq: number | null =
    unitMinKoli !== null && unitMinKoli !== undefined ? Number(unitMinKoli) : null;

  if (minReq === null) {
    if (normalizedType === 'E-BV') minReq = 30;
    else if (normalizedType === 'E-LT') minReq = 50;
  }

  if (minReq === null || minReq <= 0) {
    return {
      isValid: true,
      minRequired: null,
      totalKoli,
      deficit: 0,
      warningMessage: null,
    };
  }

  if (totalKoli < minReq) {
    return {
      isValid: false,
      minRequired: minReq,
      totalKoli,
      deficit: minReq - totalKoli,
      warningMessage: `Belum memenuhi minimum (${totalKoli} / ${minReq} koli untuk unit ${normalizedType})`,
    };
  }

  return {
    isValid: true,
    minRequired: minReq,
    totalKoli,
    deficit: 0,
    warningMessage: null,
  };
}

export interface CustomerRuleCheck {
  hasWarning: boolean;
  messages: string[];
}

export function checkCustomerRules(
  customer: CustomerRule | undefined | null,
  unitType: string,
  vendorName: string
): CustomerRuleCheck {
  if (!customer) return { hasWarning: false, messages: [] };
  const messages: string[] = [];
  const normType = normalizeUnitType(unitType);

  if (
    customer.forbiddenUnitTypes.length > 0 &&
    customer.forbiddenUnitTypes.map((t) => normalizeUnitType(t)).includes(normType)
  ) {
    messages.push(`Tipe unit ${normType} dilarang untuk customer ${customer.name}.`);
  }

  if (
    customer.allowedUnitTypes.length > 0 &&
    !customer.allowedUnitTypes.map((t) => normalizeUnitType(t)).includes(normType)
  ) {
    messages.push(
      `Customer ${customer.name} hanya mengizinkan tipe unit: ${customer.allowedUnitTypes.join(', ')}.`
    );
  }

  if (
    customer.priorityVendor &&
    vendorName &&
    customer.priorityVendor.trim().toUpperCase() !== vendorName.trim().toUpperCase()
  ) {
    messages.push(
      `Vendor prioritas ${customer.name} adalah ${customer.priorityVendor} (dipilih: ${vendorName}).`
    );
  }

  return {
    hasWarning: messages.length > 0,
    messages,
  };
}

export function checkUnitRitConflict(
  ordersOnDate: Pick<FleetOrder, 'id' | 'allocatedUnitId' | 'rit' | 'consoleGroup'>[],
  unitId: number,
  rit: number,
  consoleGroup?: string,
  excludeOrderIds: number[] = []
): { hasConflict: boolean; reason: string | null } {
  const existing = ordersOnDate.filter(
    (o) =>
      o.allocatedUnitId === unitId &&
      o.rit === rit &&
      !excludeOrderIds.includes(o.id)
  );

  if (existing.length === 0) {
    return { hasConflict: false, reason: null };
  }

  // If both share the same non-empty consoleGroup, it's a deliberate multi-drop console trip
  if (consoleGroup && existing.every((e) => e.consoleGroup === consoleGroup)) {
    return { hasConflict: false, reason: null };
  }

  return {
    hasConflict: true,
    reason: `Unit sudah terpakai pada Rit ${rit} di tanggal ini. Gunakan Rit lain atau gabungkan dalam Console yang sama.`,
  };
}

export interface UnitSuggestion {
  unit: FleetUnit;
  score: number;
  isContract: boolean;
  suggestedActualType: string;
  reasons: string[];
  warnings: string[];
}

export function suggestUnitForOrder(
  order: Pick<FleetOrder, 'unitCharge' | 'colly' | 'rit' | 'project'>,
  units: FleetUnit[],
  ordersOnDate: FleetOrder[],
  customer?: CustomerRule | null
): UnitSuggestion[] {
  const requestedType = normalizeUnitType(order.unitCharge || 'CDE');
  const activeUnits = units.filter((u) => u.status === 'aktif');

  const suggestions: UnitSuggestion[] = [];

  for (const unit of activeUnits) {
    const conflict = checkUnitRitConflict(ordersOnDate, unit.id, order.rit || 1);
    if (conflict.hasConflict) continue;

    const isContract = !unit.isOnCall && unit.vendorType === 'Kontrak';
    const unitNormType = normalizeUnitType(unit.unitType);
    const typeMatchesDirectly = unitNormType === requestedType;
    const canServeAsGm = requestedType === 'GM' && unit.allowAsGm;

    if (!typeMatchesDirectly && !canServeAsGm && requestedType !== '') {
      // Allow fallback suggestions with lower score if contract
      if (!isContract) continue;
    }

    const suggestedActualType = canServeAsGm ? 'GM' : unitNormType;
    const customerCheck = checkCustomerRules(
      customer,
      suggestedActualType,
      unit.vendorName || ''
    );
    const minCheck = validateMinimumKoli(
      suggestedActualType,
      unit.minKoli,
      order.colly
    );

    let score = 0;
    const reasons: string[] = [];
    const warnings: string[] = [];

    if (isContract) {
      score += 100;
      reasons.push('Unit Kontrak prioritas');
    } else {
      score += 20;
      reasons.push('Unit On-call');
    }

    // Prefer units not used at all today
    const usedToday = ordersOnDate.some((o) => o.allocatedUnitId === unit.id);
    if (!usedToday) {
      score += 40;
      reasons.push('Masih kosong hari ini');
    } else {
      score += 10;
      reasons.push(`Tersedia untuk Rit ${order.rit || 1}`);
    }

    if (typeMatchesDirectly) {
      score += 35;
      reasons.push(`Tipe sesuai (${unitNormType})`);
    } else if (canServeAsGm) {
      score += 25;
      reasons.push('Unit Primex dapat dialokasikan sebagai GM');
    } else {
      score -= 20;
      warnings.push(`Tipe unit ${unitNormType} berbeda dari permintaan ${requestedType}`);
    }

    if (customer?.priorityVendor && unit.vendorName === customer.priorityVendor) {
      score += 15;
      reasons.push(`Vendor prioritas ${customer.name}`);
    }

    if (!minCheck.isValid && minCheck.warningMessage) {
      score -= 15;
      warnings.push(minCheck.warningMessage);
    }

    if (customerCheck.hasWarning) {
      score -= 25;
      warnings.push(...customerCheck.messages);
    }

    suggestions.push({
      unit,
      score,
      isContract,
      suggestedActualType,
      reasons,
      warnings,
    });
  }

  return suggestions.sort((a, b) => b.score - a.score).slice(0, 6);
}

export interface ParsedImportRow {
  rowIndex: number;
  planDate: string;
  deliveryDate: string;
  week: string;
  project: string;
  pickup: string;
  route: string;
  destination: string;
  colly: number;
  qtyReq: number;
  unitCharge: string;
  qtyAllocated: number;
  actualUnit: string;
  noted: string;
  remarks: string;
  vendorName: string;
  driverName: string;
  driverPhone: string;
  nopol: string;
  status: TripStatus;
  rit: number;
  pic: string;
  atd: string;
  monthLabel: string;
  consoleGroup: string;
  duplicateKey: string;
  issues: string[];
  isDuplicate: boolean;
}

export const DEFAULT_EXCEL_COLUMN_MAP: Record<string, string> = {
  planDate: 'DATE',
  deliveryDate: 'DELIVERY DATE',
  week: 'WEEK',
  project: 'PROJECT',
  pickup: 'PICKUP',
  route: 'ROUTE',
  destination: 'DESTINATION',
  colly: 'COLLY',
  qtyReq: 'QTY REQ',
  unitCharge: 'UNIT CHARGE',
  qtyAllocated: 'QTY ALLOCATED',
  actualUnit: 'ACTUAL UNIT',
  noted: 'NOTED',
  remarks: 'REMARKS',
  vendorName: 'Allocation',
  driverName: 'DRIVER',
  driverPhone: 'NO HP DRIVER',
  nopol: 'NOPOL',
  status: 'STATUS',
  pic: 'PIC',
  atd: 'ATD',
  monthLabel: 'Month',
};

export function parseExcelRows(
  rawRows: Record<string, unknown>[],
  columnMap: Record<string, string>,
  vendors: Vendor[],
  vendorAliases: VendorAlias[],
  unitTypeAliases: UnitTypeAlias[],
  existingDuplicateKeys: Set<string>
): { validRows: ParsedImportRow[]; problemRows: ParsedImportRow[] } {
  const validRows: ParsedImportRow[] = [];
  const problemRows: ParsedImportRow[] = [];
  const seenKeys = new Set<string>(existingDuplicateKeys);

  const getVal = (row: Record<string, unknown>, field: string): unknown => {
    const colName = columnMap[field];
    if (!colName) return '';
    if (colName in row) return row[colName];
    const matchedKey = Object.keys(row).find(
      (k) => k.trim().toUpperCase() === colName.trim().toUpperCase()
    );
    return matchedKey ? row[matchedKey] : '';
  };

  rawRows.forEach((row, idx) => {
    const values = Object.values(row).map((v) => String(v ?? '').trim());
    if (values.every((v) => v === '')) return; // skip empty row

    const issues: string[] = [];
    const rawDate = getVal(row, 'planDate');
    const planDate = parseFlexibleDate(rawDate);
    if (!planDate) {
      issues.push('Tanggal (DATE) kosong atau format tidak valid');
    }

    const project = String(getVal(row, 'project') ?? '').trim().toUpperCase();
    if (!project) {
      issues.push('PROJECT kosong');
    }

    const pickup = String(getVal(row, 'pickup') ?? '').trim();
    const route = String(getVal(row, 'route') ?? '').trim();
    const destination = String(getVal(row, 'destination') ?? '').trim();
    if (!destination) {
      issues.push('DESTINATION kosong');
    }

    const colly = Math.max(0, Math.round(Number(getVal(row, 'colly')) || 0));
    const qtyReq = Math.max(0, Math.round(Number(getVal(row, 'qtyReq')) || 0));
    const qtyAllocated = Math.max(0, Math.round(Number(getVal(row, 'qtyAllocated')) || 0));

    const unitCharge = normalizeUnitType(
      String(getVal(row, 'unitCharge') ?? ''),
      unitTypeAliases
    );
    const actualUnit = normalizeUnitType(
      String(getVal(row, 'actualUnit') ?? ''),
      unitTypeAliases
    );

    const rawVendor = String(getVal(row, 'vendorName') ?? '');
    const normalizedVen = normalizeVendor(rawVendor, vendors, vendorAliases);

    const rawDeliveryDate = getVal(row, 'deliveryDate');
    const deliveryDate = parseFlexibleDate(rawDeliveryDate) || planDate;

    const nopol = normalizeNopol(getVal(row, 'nopol') as string);
    const driverName = String(getVal(row, 'driverName') ?? '').trim();
    const driverPhone = String(getVal(row, 'driverPhone') ?? '').trim();
    const noted = String(getVal(row, 'noted') ?? '').trim();
    const remarks = String(getVal(row, 'remarks') ?? '').trim();
    const { status, rit } = parseStatusAndRit(
      String(getVal(row, 'status') ?? ''),
      null
    );
    const consoleGroup = extractConsoleGroup(noted);

    const duplicateKey = buildDuplicateKey(
      planDate,
      project,
      pickup,
      destination,
      nopol
    );
    const isDuplicate = Boolean(planDate && project && destination && seenKeys.has(duplicateKey));
    if (isDuplicate) {
      issues.push('Duplikat (kombinasi tanggal + project + pickup + tujuan + nopol sudah ada)');
    } else if (planDate && project && destination) {
      seenKeys.add(duplicateKey);
    }

    const parsed: ParsedImportRow = {
      rowIndex: idx + 2,
      planDate,
      deliveryDate,
      week: String(getVal(row, 'week') ?? '').trim(),
      project,
      pickup,
      route,
      destination,
      colly,
      qtyReq,
      unitCharge,
      qtyAllocated,
      actualUnit,
      noted,
      remarks,
      vendorName: normalizedVen.vendorName,
      driverName,
      driverPhone,
      nopol,
      status,
      rit,
      pic: String(getVal(row, 'pic') ?? '').trim(),
      atd: String(getVal(row, 'atd') ?? '').trim(),
      monthLabel: String(getVal(row, 'monthLabel') ?? '').trim(),
      consoleGroup,
      duplicateKey,
      issues,
      isDuplicate,
    };

    if (issues.length > 0) {
      problemRows.push(parsed);
    } else {
      validRows.push(parsed);
    }
  });

  return { validRows, problemRows };
}

export function formatWhatsAppSummary(
  planDate: string,
  orders: FleetOrder[]
): string {
  const allocated = orders.filter((o) => o.allocatedUnitId || o.nopol);
  const unallocated = orders.filter((o) => !o.allocatedUnitId && !o.nopol);

  const lines: string[] = [
    `*FLEET PLANNING HARIAN — ${planDate}*`,
    `Total Order: ${orders.length} | Teralokasi: ${allocated.length} | Belum Alokasi: ${unallocated.length}`,
    '',
  ];

  // Group by Rit then Nopol
  const groups = new Map<string, FleetOrder[]>();
  const sorted = [...allocated].sort((a, b) => {
    if (a.rit !== b.rit) return a.rit - b.rit;
    return (a.nopol || '').localeCompare(b.nopol || '');
  });

  for (const o of sorted) {
    const key = `${o.rit}|${o.nopol || 'TANPA-NOPOL'}`;
    const list = groups.get(key) ?? [];
    list.push(o);
    groups.set(key, list);
  }

  for (const [, tripOrders] of groups) {
    const head = tripOrders[0];
    const totalColly = tripOrders.reduce((sum, item) => sum + item.colly, 0);
    const unitLabel = head.actualUnit || head.unitCharge || '-';
    const loadingTime = head.remarks ? ` (${head.remarks})` : '';
    const driverWa = buildWhatsAppUrl(head.driverPhone);
    const driverInfo = driverWa
      ? `${head.driverName || '-'} (${driverWa})`
      : head.driverName || '-';
    lines.push(
      `• *Rit ${head.rit} | ${head.nopol || '-'} (${unitLabel})* - ${head.vendorName || '-'}${loadingTime}`
    );
    lines.push(
      `  Driver: ${driverInfo} | Status: ${head.status} | Total: ${totalColly} koli`
    );
    for (const item of tripOrders) {
      const consoleTag = item.consoleGroup ? `[${item.consoleGroup}] ` : '';
      const delivTag =
        item.deliveryDate && item.deliveryDate !== item.planDate
          ? ` [Kirim: ${item.deliveryDate}]`
          : '';
      lines.push(
        `  - ${consoleTag}${item.project} | ${item.pickup || '-'} -> ${item.destination} (${item.colly} koli)${delivTag}`
      );
    }
    if (head.minKoliOverrideReason) {
      lines.push(`  Catatan Min Koli: ${head.minKoliOverrideReason}`);
    }
    lines.push('');
  }

  if (unallocated.length > 0) {
    lines.push('*BELUM DIALOKASI:*');
    for (const o of unallocated) {
      const delivTag =
        o.deliveryDate && o.deliveryDate !== o.planDate
          ? ` [Kirim: ${o.deliveryDate}]`
          : '';
      lines.push(
        `- ${o.project} | ${o.pickup || '-'} -> ${o.destination} (${o.colly} koli)${delivTag}`
      );
    }
  }

  return lines.join('\n').trim();
}

export interface ProjectAllocationSlice {
  project: string;
  qtyAllocated: number;
  tripCount: number;
  percentage: number;
}

export function aggregateProjectPieData(
  orders: Pick<
    FleetOrder,
    'project' | 'qtyAllocated' | 'colly' | 'allocatedUnitId' | 'nopol' | 'planDate' | 'rit'
  >[]
): { totalQtyAllocated: number; slices: ProjectAllocationSlice[] } {
  const byProject = new Map<string, { qtyAllocated: number; tripKeys: Set<string> }>();

  for (const o of orders) {
    const isAllocated = Boolean(o.allocatedUnitId || o.nopol || o.qtyAllocated > 0);
    if (!isAllocated) continue;

    const proj = (o.project || 'LAINNYA').trim().toUpperCase();
    const qty = o.qtyAllocated > 0 ? o.qtyAllocated : o.colly;
    if (qty <= 0) continue;

    const entry = byProject.get(proj) ?? { qtyAllocated: 0, tripKeys: new Set<string>() };
    entry.qtyAllocated += qty;
    entry.tripKeys.add(`${o.planDate}|${o.nopol || o.allocatedUnitId || 'UNIT'}|${o.rit}`);
    byProject.set(proj, entry);
  }

  const totalQtyAllocated = Array.from(byProject.values()).reduce(
    (sum, item) => sum + item.qtyAllocated,
    0
  );

  const slices: ProjectAllocationSlice[] = Array.from(byProject.entries())
    .map(([project, item]) => ({
      project,
      qtyAllocated: item.qtyAllocated,
      tripCount: item.tripKeys.size,
      percentage:
        totalQtyAllocated > 0
          ? Math.round((item.qtyAllocated / totalQtyAllocated) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.qtyAllocated - a.qtyAllocated);

  return { totalQtyAllocated, slices };
}

export function getTodayLocalIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function shiftIsoDate(isoDate: string, offsetDays: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + offsetDays);
    return getTodayLocalIsoDate(fallback);
  }
  const d = new Date(parts[0], parts[1] - 1, parts[2] + offsetDays);
  return getTodayLocalIsoDate(d);
}

export function getMonthStartIsoDate(isoDate: string): string {
  const clean = parseFlexibleDate(isoDate) || getTodayLocalIsoDate();
  return `${clean.slice(0, 7)}-01`;
}

export function getMonthEndIsoDate(isoDate: string): string {
  const clean = parseFlexibleDate(isoDate) || getTodayLocalIsoDate();
  const [year, month] = clean.split('-').map(Number);
  const lastDay = new Date(year, month, 0);
  return getTodayLocalIsoDate(lastDay);
}

export function computeCopiedDeliveryDate(
  sourcePlanDate: string,
  sourceDeliveryDate: string | null | undefined,
  targetPlanDate: string
): string {
  if (!sourceDeliveryDate || sourceDeliveryDate === sourcePlanDate) {
    return targetPlanDate;
  }
  const srcPlanMs = Date.parse(`${sourcePlanDate}T00:00:00Z`);
  const srcDelivMs = Date.parse(`${sourceDeliveryDate}T00:00:00Z`);
  if (Number.isNaN(srcPlanMs) || Number.isNaN(srcDelivMs)) {
    return targetPlanDate;
  }
  const diffDays = Math.round((srcDelivMs - srcPlanMs) / 86400000);
  return shiftIsoDate(targetPlanDate, diffDays);
}
