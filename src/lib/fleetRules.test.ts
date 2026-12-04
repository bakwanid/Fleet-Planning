import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateProjectPieData,
  buildDuplicateKey,
  buildWhatsAppUrl,
  checkCustomerRules,
  checkUnitRitConflict,
  computeCopiedDeliveryDate,
  DEFAULT_EXCEL_COLUMN_MAP,
  extractConsoleGroup,
  formatWhatsAppSummary,
  getMonthEndIsoDate,
  getMonthStartIsoDate,
  getTodayLocalIsoDate,
  normalizeNopol,
  normalizePhoneForWhatsApp,
  normalizeUnitType,
  normalizeVendor,
  parseExcelRows,
  parseFlexibleDate,
  parseStatusAndRit,
  shiftIsoDate,
  suggestUnitForOrder,
  validateMinimumKoli,
} from './fleetRules';
import type { CustomerRule, FleetOrder, FleetUnit, Vendor, VendorAlias } from '../types/fleet';

test('normalizeNopol strips whitespace and invisible chars and uppercases', () => {
  assert.equal(normalizeNopol(' b 9106\u200B bmv '), 'B9106BMV');
  assert.equal(normalizeNopol('dd-8599 kv'), 'DD8599KV');
  assert.equal(normalizeNopol(null), '');
});

test('normalizeUnitType handles eLT, eBV, CDE BAK and aliases', () => {
  const aliases = [
    { alias: 'eLT', unitTypeCode: 'E-LT' },
    { alias: 'CDE BAK', unitTypeCode: 'CDE' },
  ];
  assert.equal(normalizeUnitType('eLT', aliases), 'E-LT');
  assert.equal(normalizeUnitType('ELT', aliases), 'E-LT');
  assert.equal(normalizeUnitType('eBV'), 'E-BV');
  assert.equal(normalizeUnitType('CDE BAK', aliases), 'CDE');
});

test('normalizeVendor resolves AB and AB CARGO to AB Cargo', () => {
  const vendors: Vendor[] = [
    { id: 1, name: 'Aulia', type: 'Kontrak', isActive: true, notes: '' },
    { id: 3, name: 'AB Cargo', type: 'Kontrak', isActive: true, notes: '' },
  ];
  const aliases: VendorAlias[] = [
    { id: 1, alias: 'AB', vendorId: 3 },
    { id: 2, alias: 'AB CARGO', vendorId: 3 },
  ];
  assert.deepEqual(normalizeVendor('AB', vendors, aliases), {
    vendorId: 3,
    vendorName: 'AB Cargo',
  });
  assert.deepEqual(normalizeVendor('ab cargo ', vendors, aliases), {
    vendorId: 3,
    vendorName: 'AB Cargo',
  });
});

test('parseStatusAndRit separates CONTRACT RIT 2 into Contract and rit=2', () => {
  assert.deepEqual(parseStatusAndRit('CONTRACT RIT 2'), { status: 'Contract', rit: 2 });
  assert.deepEqual(parseStatusAndRit('ON CALL RIT 3'), { status: 'On-call', rit: 3 });
  assert.deepEqual(parseStatusAndRit('DSV'), { status: 'DSV', rit: 1 });
  assert.deepEqual(parseStatusAndRit('REROUTE'), { status: 'Reroute', rit: 1 });
});

test('extractConsoleGroup detects CONSOLE 1..6', () => {
  assert.equal(extractConsoleGroup('Gabung CONSOLE 2 area utara'), 'CONSOLE 2');
  assert.equal(extractConsoleGroup('Tanpa console'), '');
});

test('parseFlexibleDate parses ISO, DD/MM/YYYY, and Excel serial', () => {
  assert.equal(parseFlexibleDate('2026-11-17'), '2026-11-17');
  assert.equal(parseFlexibleDate('17/11/2026'), '2026-11-17');
  assert.equal(parseFlexibleDate(46343), '2026-11-17');
});

test('validateMinimumKoli enforces 30 for E-BV and 50 for E-LT', () => {
  const ebvFail = validateMinimumKoli('E-BV', 30, 24);
  assert.equal(ebvFail.isValid, false);
  assert.equal(ebvFail.deficit, 6);
  assert.match(ebvFail.warningMessage!, /Belum memenuhi minimum/);

  const eltPass = validateMinimumKoli('E-LT', null, 55);
  assert.equal(eltPass.isValid, true);

  const cdePass = validateMinimumKoli('CDE', null, 5);
  assert.equal(cdePass.isValid, true);
});

test('checkUnitRitConflict prevents double booking unless same console group', () => {
  const existing = [
    { id: 1, allocatedUnitId: 10, rit: 1, consoleGroup: 'CONSOLE 1' },
  ];
  assert.equal(checkUnitRitConflict(existing, 10, 1).hasConflict, true);
  assert.equal(checkUnitRitConflict(existing, 10, 1, 'CONSOLE 1').hasConflict, false);
  assert.equal(checkUnitRitConflict(existing, 10, 2).hasConflict, false);
});

test('checkCustomerRules flags forbidden unit types and non-priority vendor', () => {
  const cust: CustomerRule = {
    id: 1,
    name: 'NIKE',
    defaultPickup: 'F14',
    routes: ['Jakarta'],
    allowedUnitTypes: ['CDE', 'E-LT', 'WB'],
    forbiddenUnitTypes: ['GM'],
    priorityVendor: 'Aulia',
    defaultLoadingTime: 'Jam 08:00',
    notes: '',
  };
  const check = checkCustomerRules(cust, 'GM', 'Primex');
  assert.equal(check.hasWarning, true);
  assert.equal(check.messages.length, 3);
});

test('suggestUnitForOrder prioritizes available contract units then on-call', () => {
  const units: FleetUnit[] = [
    {
      id: 1,
      nopol: 'B9734TXS',
      driverName: 'Budi',
      driverPhone: '081234567890',
      vendorId: 1,
      vendorName: 'Aulia',
      vendorType: 'Kontrak',
      unitType: 'CDE',
      status: 'aktif',
      minKoli: null,
      allowAsGm: false,
      isOnCall: false,
      notes: '',
    },
    {
      id: 2,
      nopol: 'B9273TCD',
      driverName: 'Andi',
      driverPhone: '',
      vendorId: 2,
      vendorName: 'Primex',
      vendorType: 'Kontrak',
      unitType: 'CDE',
      status: 'aktif',
      minKoli: null,
      allowAsGm: true,
      isOnCall: false,
      notes: '',
    },
    {
      id: 3,
      nopol: 'B9999ONC',
      driverName: 'OnCall',
      driverPhone: '',
      vendorId: 4,
      vendorName: 'NTA',
      vendorType: 'On-call',
      unitType: 'GM',
      status: 'aktif',
      minKoli: null,
      allowAsGm: false,
      isOnCall: true,
      notes: '',
    },
  ];

  const suggestions = suggestUnitForOrder(
    { unitCharge: 'GM', colly: 40, rit: 1, project: 'NIKE' },
    units,
    [],
    null
  );
  assert.equal(suggestions[0].unit.nopol, 'B9273TCD');
  assert.equal(suggestions[0].suggestedActualType, 'GM');
});

test('parseExcelRows normalizes values, catches problems and duplicates', () => {
  const vendors: Vendor[] = [
    { id: 3, name: 'AB Cargo', type: 'Kontrak', isActive: true, notes: '' },
  ];
  const aliases: VendorAlias[] = [{ id: 1, alias: 'AB CARGO', vendorId: 3 }];
  const existingKeys = new Set<string>([
    buildDuplicateKey('2026-11-17', 'NIKE', 'F14', 'Bandung', 'B9909SEU'),
  ]);

  const { validRows, problemRows } = parseExcelRows(
    [
      {
        DATE: '2026-11-17',
        PROJECT: 'NIKE',
        PICKUP: 'F14',
        DESTINATION: 'Surabaya',
        COLLY: 60,
        'UNIT CHARGE': 'eLT',
        Allocation: 'AB CARGO',
        NOPOL: 'b 9909 seu',
        STATUS: 'CONTRACT RIT 2',
        NOTED: 'CONSOLE 1',
      },
      {
        DATE: '2026-11-17',
        PROJECT: 'NIKE',
        PICKUP: 'F14',
        DESTINATION: 'Bandung',
        COLLY: 20,
        NOPOL: 'B9909SEU',
      },
      {
        DATE: '',
        PROJECT: '',
        DESTINATION: '',
      },
      {
        DATE: 'tanggal-salah',
        PROJECT: 'NIKE',
        DESTINATION: '',
      },
    ],
    DEFAULT_EXCEL_COLUMN_MAP,
    vendors,
    aliases,
    [],
    existingKeys
  );

  assert.equal(validRows.length, 1);
  assert.equal(validRows[0].unitCharge, 'E-LT');
  assert.equal(validRows[0].vendorName, 'AB Cargo');
  assert.equal(validRows[0].nopol, 'B9909SEU');
  assert.equal(validRows[0].status, 'Contract');
  assert.equal(validRows[0].rit, 2);
  assert.equal(validRows[0].consoleGroup, 'CONSOLE 1');
  assert.equal(problemRows.length, 2);
  assert.equal(problemRows[0].isDuplicate, true);
});

test('formatWhatsAppSummary produces readable Indonesian summary with driver WA & deliveryDate', () => {
  const sampleOrders: FleetOrder[] = [
    {
      id: 1,
      planDate: '2026-11-17',
      deliveryDate: '2026-11-18',
      week: 'W46',
      project: 'NIKE',
      pickup: 'F14',
      route: 'JKT-BDG',
      destination: 'Bandung',
      colly: 45,
      qtyReq: 45,
      unitCharge: 'CDE',
      qtyAllocated: 45,
      actualUnit: 'CDE',
      noted: '',
      remarks: 'Jam 08:00',
      vendorName: 'Aulia',
      driverName: 'Surya',
      driverPhone: '0812-3456-7890',
      nopol: 'B9734TXS',
      status: 'Contract',
      rit: 1,
      pic: 'Planner',
      atd: '',
      monthLabel: 'Nov',
      consoleGroup: '',
      allocatedUnitId: 1,
      minKoliOverrideReason: '',
      duplicateKey: 'k1',
      createdBy: 'planner',
    },
  ];
  const summary = formatWhatsAppSummary('2026-11-17', sampleOrders);
  assert.match(summary, /FLEET PLANNING HARIAN/);
  assert.match(summary, /B9734TXS/);
  assert.match(summary, /Bandung/);
  assert.match(summary, /https:\/\/wa\.me\/6281234567890/);
  assert.match(summary, /Kirim: 2026-11-18/);
});

test('aggregateProjectPieData sums allocated qty per project and excludes unallocated orders', () => {
  const result = aggregateProjectPieData([
    { project: 'NIKE', qtyAllocated: 35, colly: 35, allocatedUnitId: 1, nopol: 'B9734TXS', planDate: '2026-11-17', rit: 1 },
    { project: 'NIKE', qtyAllocated: 27, colly: 27, allocatedUnitId: 1, nopol: 'B9734TXS', planDate: '2026-11-17', rit: 1 },
    { project: 'MAA', qtyAllocated: 55, colly: 55, allocatedUnitId: 2, nopol: 'B9273TCD', planDate: '2026-11-17', rit: 1 },
    { project: 'ADIDAS', qtyAllocated: 0, colly: 54, allocatedUnitId: null, nopol: '', planDate: '2026-11-17', rit: 1 },
  ]);
  assert.equal(result.totalQtyAllocated, 117);
  assert.equal(result.slices.length, 2);
  assert.equal(result.slices[0].project, 'NIKE');
  assert.equal(result.slices[0].qtyAllocated, 62);
  assert.equal(result.slices[0].tripCount, 1);
  assert.equal(result.slices[1].project, 'MAA');
  assert.equal(result.slices[1].qtyAllocated, 55);
});

test('date helpers return local calendar dates, shifts, and month bounds without UTC drift', () => {
  const d = new Date(2026, 10, 20, 0, 15, 0); // 20 Nov 2026 00:15 local time
  assert.equal(getTodayLocalIsoDate(d), '2026-11-20');
  assert.equal(shiftIsoDate('2026-11-20', -1), '2026-11-19');
  assert.equal(shiftIsoDate('2026-12-01', -1), '2026-11-30');
  assert.equal(getMonthStartIsoDate('2026-11-20'), '2026-11-01');
  assert.equal(getMonthEndIsoDate('2026-11-20'), '2026-11-30');
  assert.equal(getMonthEndIsoDate('2024-02-10'), '2024-02-29'); // leap year
});

test('normalizePhoneForWhatsApp and buildWhatsAppUrl format Indonesian phone numbers cleanly', () => {
  assert.equal(normalizePhoneForWhatsApp('0812-3456-7890'), '6281234567890');
  assert.equal(normalizePhoneForWhatsApp('+62 813 9988 7766'), '6281399887766');
  assert.equal(normalizePhoneForWhatsApp('8123456789'), '628123456789');
  assert.equal(normalizePhoneForWhatsApp('123'), '');
  assert.equal(buildWhatsAppUrl('0812-3456-7890'), 'https://wa.me/6281234567890');
  assert.equal(buildWhatsAppUrl(''), null);
});

test('computeCopiedDeliveryDate preserves offset or defaults to targetPlanDate', () => {
  assert.equal(computeCopiedDeliveryDate('2026-12-03', '2026-12-03', '2026-12-04'), '2026-12-04');
  assert.equal(computeCopiedDeliveryDate('2026-12-03', '2026-12-04', '2026-12-05'), '2026-12-06');
  assert.equal(computeCopiedDeliveryDate('2026-12-03', '', '2026-12-04'), '2026-12-04');
});
