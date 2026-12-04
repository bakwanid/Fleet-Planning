import { db } from './index.ts';
import {
  customers,
  importTemplates,
  orders,
  unitTypeAliases,
  unitTypes,
  units,
  users,
  vendorAliases,
  vendors,
} from './schema.ts';
import { hashPassword } from './users.ts';
import {
  buildDuplicateKey,
  DEFAULT_EXCEL_COLUMN_MAP,
  getTodayLocalIsoDate,
  shiftIsoDate,
} from '../lib/fleetRules.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  // 1. Seed Users (simple login accounts for Admin, Planner, Viewer)
  const existingUsers = await db.select().from(users);
  if (existingUsers.length === 0) {
    await db
      .insert(users)
      .values([
        {
          uid: 'staff-admin',
          email: 'admin@fleet.local',
          name: 'Admin Transport',
          role: 'admin',
          passwordHash: hashPassword('admin123'),
        },
        {
          uid: 'staff-planner',
          email: 'planner@fleet.local',
          name: 'Planner Harian',
          role: 'planner',
          passwordHash: hashPassword('planner123'),
        },
        {
          uid: 'staff-viewer',
          email: 'viewer@fleet.local',
          name: 'Viewer Operasional',
          role: 'viewer',
          passwordHash: hashPassword('viewer123'),
        },
      ])
      .onConflictDoNothing();
  }

  // 2. Seed Vendors
  const existingVendors = await db.select().from(vendors);
  if (existingVendors.length === 0) {
    await db
      .insert(vendors)
      .values([
        { name: 'Aulia', type: 'Kontrak', isActive: true, notes: 'Vendor kontrak utama (CDE, E-LT, E-BV)' },
        { name: 'Primex', type: 'Kontrak', isActive: true, notes: 'Vendor kontrak CDE (bisa dialokasikan sebagai GM)' },
        { name: 'AB Cargo', type: 'Kontrak', isActive: true, notes: 'Vendor kontrak khusus unit Wingbox (WB)' },
        { name: 'NTA', type: 'On-call', isActive: true, notes: 'Vendor on-call reguler' },
        { name: 'Ningrat', type: 'On-call', isActive: true, notes: 'Vendor on-call Jabodetabek' },
        { name: 'Yukita', type: 'On-call', isActive: true, notes: 'Vendor on-call Jawa Barat' },
        { name: 'MIT', type: 'On-call', isActive: true, notes: 'Vendor on-call' },
        { name: 'Medali', type: 'On-call', isActive: true, notes: 'Vendor on-call' },
        { name: 'Expressindo', type: 'On-call', isActive: true, notes: 'Vendor on-call ekspres' },
        { name: 'DSV', type: 'On-call', isActive: true, notes: 'Partner DSV / on-call' },
      ])
      .onConflictDoNothing();
  }

  const allVendors = await db.select().from(vendors);
  const vendorByName = new Map(allVendors.map((v) => [v.name, v]));

  // 3. Seed Vendor Aliases
  const abCargo = vendorByName.get('AB Cargo');
  const aulia = vendorByName.get('Aulia');
  const primex = vendorByName.get('Primex');
  if (abCargo && aulia && primex) {
    await db
      .insert(vendorAliases)
      .values([
        { alias: 'AB', vendorId: abCargo.id },
        { alias: 'AB CARGO', vendorId: abCargo.id },
        { alias: 'AULIA', vendorId: aulia.id },
        { alias: 'PRIMEX', vendorId: primex.id },
      ])
      .onConflictDoNothing();
  }

  // 4. Seed Unit Types & Aliases
  await db
    .insert(unitTypes)
    .values([
      { code: 'CDE', description: 'Colt Diesel Engkel', defaultMinKoli: null },
      { code: 'E-LT', description: 'Engkel Long / Light Truck', defaultMinKoli: 50 },
      { code: 'E-BV', description: 'Engkel Box Van', defaultMinKoli: 30 },
      { code: 'WB', description: 'Wingbox', defaultMinKoli: null },
      { code: 'GM', description: 'Gran Max / Blind Van', defaultMinKoli: null },
      { code: 'CDD', description: 'Colt Diesel Double', defaultMinKoli: null },
      { code: 'CDDL', description: 'Colt Diesel Double Long', defaultMinKoli: null },
      { code: 'CDEL', description: 'Colt Diesel Engkel Long', defaultMinKoli: null },
    ])
    .onConflictDoNothing();

  await db
    .insert(unitTypeAliases)
    .values([
      { alias: 'eLT', unitTypeCode: 'E-LT' },
      { alias: 'ELT', unitTypeCode: 'E-LT' },
      { alias: 'eBV', unitTypeCode: 'E-BV' },
      { alias: 'EBV', unitTypeCode: 'E-BV' },
      { alias: 'CDE BAK', unitTypeCode: 'CDE' },
      { alias: 'CDE BOX', unitTypeCode: 'CDE' },
      { alias: 'WINGBOX', unitTypeCode: 'WB' },
      { alias: 'GRANMAX', unitTypeCode: 'GM' },
      { alias: 'GRANDMAX', unitTypeCode: 'GM' },
    ])
    .onConflictDoNothing();

  // 5. Seed 15 Contract Units (exact nopols & min koli from spec)
  const existingUnits = await db.select().from(units);
  if (existingUnits.length === 0 && aulia && primex && abCargo) {
    await db
      .insert(units)
      .values([
        // Aulia: 3 CDE, 2 E-LT (min 50), 1 E-BV (min 30)
        { nopol: 'B9734TXS', driverName: 'Hendra Wijaya', vendorId: aulia.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: false, isOnCall: false, notes: 'CDE standar Aulia' },
        { nopol: 'B9210KRO', driverName: 'Slamet Riyadi', vendorId: aulia.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: false, isOnCall: false, notes: 'CDE standar Aulia' },
        { nopol: 'B9288WZM', driverName: 'Dedi Kurniawan', vendorId: aulia.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: false, isOnCall: false, notes: 'CDE standar Aulia' },
        { nopol: 'B9106BMV', driverName: 'Agus Santoso', vendorId: aulia.id, unitType: 'E-LT', status: 'aktif', minKoli: 50, allowAsGm: false, isOnCall: false, notes: 'Minimum 50 koli' },
        { nopol: 'B9107BMV', driverName: 'Rudi Hartono', vendorId: aulia.id, unitType: 'E-LT', status: 'aktif', minKoli: 50, allowAsGm: false, isOnCall: false, notes: 'Minimum 50 koli' },
        { nopol: 'B9017BMV', driverName: 'Fajar Nugroho', vendorId: aulia.id, unitType: 'E-BV', status: 'aktif', minKoli: 30, allowAsGm: false, isOnCall: false, notes: 'Minimum 30 koli' },
        // Primex: 8 CDE (boleh dialokasikan sebagai tipe GM)
        { nopol: 'B9273TCD', driverName: 'Bambang S.', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'B9012UXS', driverName: 'Eko Prasetyo', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'B9674TXR', driverName: 'Wahyu Hidayat', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'B9052FCB', driverName: 'Yusuf Maulana', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'B9011UXS', driverName: 'Teguh Iman', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'B9673TXR', driverName: 'Arif Rahman', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'B9136BCI', driverName: 'Doni Setiawan', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        { nopol: 'DD8599KV', driverName: 'Rizal Fahmi', vendorId: primex.id, unitType: 'CDE', status: 'aktif', minKoli: null, allowAsGm: true, isOnCall: false, notes: 'Boleh dialokasikan sebagai GM' },
        // AB Cargo: 1 WB
        { nopol: 'B9909SEU', driverName: 'Maman Abdurrahman', vendorId: abCargo.id, unitType: 'WB', status: 'aktif', minKoli: null, allowAsGm: false, isOnCall: false, notes: 'Unit khusus Wingbox AB Cargo' },
      ])
      .onConflictDoNothing();
  }

  // 6. Seed Customers / Projects
  await db
    .insert(customers)
    .values([
      {
        name: 'NIKE',
        defaultPickup: 'F14',
        routes: ['Jakarta', 'Tangerang', 'Bekasi', 'Bandung', 'Surabaya'],
        allowedUnitTypes: ['CDE', 'E-LT', 'E-BV', 'WB', 'CDD'],
        forbiddenUnitTypes: [],
        priorityVendor: 'Aulia',
        defaultLoadingTime: 'Jam 08:00',
        notes: 'Prioritas unit box tertutup untuk pengiriman store & hub.',
      },
      {
        name: 'MAA',
        defaultPickup: 'CELLA',
        routes: ['Jakarta Selatan', 'Jakarta Pusat', 'Depok', 'Bogor'],
        allowedUnitTypes: ['CDE', 'GM', 'E-BV'],
        forbiddenUnitTypes: ['WB'],
        priorityVendor: 'Primex',
        defaultLoadingTime: 'Jam 09:00',
        notes: 'Akses loading dock mall tidak mengizinkan Wingbox.',
      },
      {
        name: 'ADIDAS',
        defaultPickup: 'E21',
        routes: ['Jakarta', 'Bekasi', 'Karawang', 'Semarang'],
        allowedUnitTypes: ['CDE', 'E-LT', 'WB', 'CDD'],
        forbiddenUnitTypes: [],
        priorityVendor: 'Aulia',
        defaultLoadingTime: 'Jam 08:30',
        notes: '',
      },
      {
        name: 'VINFAST',
        defaultPickup: 'KIDZ',
        routes: ['Cikarang', 'Karawang', 'Jakarta Utara', 'Subang'],
        allowedUnitTypes: ['CDE', 'CDD', 'CDDL', 'WB'],
        forbiddenUnitTypes: ['GM'],
        priorityVendor: 'AB Cargo',
        defaultLoadingTime: 'Jam 07:30',
        notes: 'Muatan komponen otomotif membutuhkan minimal CDE.',
      },
      {
        name: 'ELC',
        defaultPickup: 'F14',
        routes: ['Jakarta Pusat', 'Jakarta Barat', 'Tangerang'],
        allowedUnitTypes: ['E-BV', 'GM', 'CDE'],
        forbiddenUnitTypes: ['WB'],
        priorityVendor: 'Aulia',
        defaultLoadingTime: 'Jam 10:00',
        notes: 'Produk kosmetik & retail.',
      },
      {
        name: 'HUAWEI',
        defaultPickup: 'CELLA',
        routes: ['Jakarta', 'Bandung', 'Surabaya', 'Cikarang'],
        allowedUnitTypes: ['CDE', 'E-LT', 'CDD', 'WB'],
        forbiddenUnitTypes: [],
        priorityVendor: 'Primex',
        defaultLoadingTime: 'Jam 08:00',
        notes: '',
      },
      {
        name: 'LNK',
        defaultPickup: 'E21',
        routes: ['Tangerang', 'Serang', 'Cilegon', 'Bogor'],
        allowedUnitTypes: [],
        forbiddenUnitTypes: [],
        priorityVendor: '',
        defaultLoadingTime: 'Jam 09:30',
        notes: '',
      },
    ])
    .onConflictDoNothing();

  // 7. Seed Default Import Template
  await db
    .insert(importTemplates)
    .values([
      {
        customerName: 'DEFAULT',
        sheetName: 'Data Plan All',
        columnMap: DEFAULT_EXCEL_COLUMN_MAP,
      },
    ])
    .onConflictDoNothing();

  // 8. Seed Initial Orders for Today & Yesterday (if empty)
  const existingOrders = await db.select().from(orders);
  if (existingOrders.length === 0) {
    const allUnits = await db.select().from(units);
    const unitByNopol = new Map(allUnits.map((u) => [u.nopol, u]));
    const today = getTodayLocalIsoDate();
    const yesterday = shiftIsoDate(today, -1);

    const u1 = unitByNopol.get('B9734TXS');
    const u2 = unitByNopol.get('B9106BMV');
    const u3 = unitByNopol.get('B9017BMV');
    const u4 = unitByNopol.get('B9273TCD');
    const u5 = unitByNopol.get('B9909SEU');

    await db.insert(orders).values([
      // Yesterday orders (for Salin Plan & Dashboard multi-day utilization)
      {
        planDate: yesterday,
        week: 'W47',
        project: 'NIKE',
        pickup: 'F14',
        route: 'JKT-PIK',
        destination: 'Grand Indonesia & PIK Avenue',
        colly: 42,
        qtyReq: 42,
        unitCharge: 'CDE',
        qtyAllocated: 42,
        actualUnit: 'CDE',
        noted: 'CONSOLE 1',
        remarks: 'Jam 08:00',
        vendorName: 'Aulia',
        driverName: u1?.driverName || 'Hendra Wijaya',
        nopol: 'B9734TXS',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '08:15',
        monthLabel: 'November',
        consoleGroup: 'CONSOLE 1',
        allocatedUnitId: u1?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(yesterday, 'NIKE', 'F14', 'Grand Indonesia & PIK Avenue', 'B9734TXS'),
        createdBy: 'system-seed',
      },
      {
        planDate: yesterday,
        week: 'W47',
        project: 'ADIDAS',
        pickup: 'E21',
        route: 'JKT-BKS',
        destination: 'Summarecon Bekasi',
        colly: 58,
        qtyReq: 58,
        unitCharge: 'E-LT',
        qtyAllocated: 58,
        actualUnit: 'E-LT',
        noted: 'Prioritas buka toko',
        remarks: 'Jam 08:30',
        vendorName: 'Aulia',
        driverName: u2?.driverName || 'Agus Santoso',
        nopol: 'B9106BMV',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '08:40',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: u2?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(yesterday, 'ADIDAS', 'E21', 'Summarecon Bekasi', 'B9106BMV'),
        createdBy: 'system-seed',
      },
      {
        planDate: yesterday,
        week: 'W47',
        project: 'VINFAST',
        pickup: 'KIDZ',
        route: 'CKR-KRW',
        destination: 'Hub Karawang Barat',
        colly: 120,
        qtyReq: 120,
        unitCharge: 'WB',
        qtyAllocated: 120,
        actualUnit: 'WB',
        noted: '',
        remarks: 'Jam 07:30',
        vendorName: 'AB Cargo',
        driverName: u5?.driverName || 'Maman Abdurrahman',
        nopol: 'B9909SEU',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '07:45',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: u5?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(yesterday, 'VINFAST', 'KIDZ', 'Hub Karawang Barat', 'B9909SEU'),
        createdBy: 'system-seed',
      },
      // Today orders (mix of allocated + unallocated so planner can immediately assign & validate)
      {
        planDate: today,
        week: 'W47',
        project: 'NIKE',
        pickup: 'F14',
        route: 'JKT-PST',
        destination: 'Senayan City',
        colly: 35,
        qtyReq: 35,
        unitCharge: 'CDE',
        qtyAllocated: 35,
        actualUnit: 'CDE',
        noted: 'CONSOLE 1',
        remarks: 'Jam 08:00',
        vendorName: 'Aulia',
        driverName: u1?.driverName || 'Hendra Wijaya',
        nopol: 'B9734TXS',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '',
        monthLabel: 'November',
        consoleGroup: 'CONSOLE 1',
        allocatedUnitId: u1?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'NIKE', 'F14', 'Senayan City', 'B9734TXS'),
        createdBy: 'system-seed',
      },
      {
        planDate: today,
        week: 'W47',
        project: 'NIKE',
        pickup: 'F14',
        route: 'JKT-PST',
        destination: 'Plaza Indonesia',
        colly: 22,
        qtyReq: 22,
        unitCharge: 'CDE',
        qtyAllocated: 22,
        actualUnit: 'CDE',
        noted: 'CONSOLE 1',
        remarks: 'Jam 08:00',
        vendorName: 'Aulia',
        driverName: u1?.driverName || 'Hendra Wijaya',
        nopol: 'B9734TXS',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '',
        monthLabel: 'November',
        consoleGroup: 'CONSOLE 1',
        allocatedUnitId: u1?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'NIKE', 'F14', 'Plaza Indonesia', 'B9734TXS'),
        createdBy: 'system-seed',
      },
      {
        planDate: today,
        week: 'W47',
        project: 'MAA',
        pickup: 'CELLA',
        route: 'JKT-SLT',
        destination: 'Pondok Indah Mall',
        colly: 18,
        qtyReq: 18,
        unitCharge: 'GM',
        qtyAllocated: 18,
        actualUnit: 'GM',
        noted: 'Gunakan unit Primex sebagai GM',
        remarks: 'Jam 09:00',
        vendorName: 'Primex',
        driverName: u4?.driverName || 'Bambang S.',
        nopol: 'B9273TCD',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: u4?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'MAA', 'CELLA', 'Pondok Indah Mall', 'B9273TCD'),
        createdBy: 'system-seed',
      },
      {
        planDate: today,
        week: 'W47',
        project: 'ELC',
        pickup: 'F14',
        route: 'JKT-BRT',
        destination: 'Central Park Mall',
        colly: 24,
        qtyReq: 24,
        unitCharge: 'E-BV',
        qtyAllocated: 24,
        actualUnit: 'E-BV',
        noted: 'Pengiriman mendesak pagi',
        remarks: 'Jam 10:00',
        vendorName: 'Aulia',
        driverName: u3?.driverName || 'Fajar Nugroho',
        nopol: 'B9017BMV',
        status: 'Contract',
        rit: 1,
        pic: 'Planner Harian',
        atd: '',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: u3?.id ?? null,
        minKoliOverrideReason: 'Pengiriman prioritas launching toko baru meski koli di bawah minimum 30.',
        duplicateKey: buildDuplicateKey(today, 'ELC', 'F14', 'Central Park Mall', 'B9017BMV'),
        createdBy: 'system-seed',
      },
      // Unallocated orders waiting for planner
      {
        planDate: today,
        week: 'W47',
        project: 'ADIDAS',
        pickup: 'E21',
        route: 'JKT-UTR',
        destination: 'Mall Kelapa Gading',
        colly: 54,
        qtyReq: 54,
        unitCharge: 'E-LT',
        qtyAllocated: 0,
        actualUnit: '',
        noted: '',
        remarks: 'Jam 08:30',
        vendorName: '',
        driverName: '',
        nopol: '',
        status: 'Contract',
        rit: 1,
        pic: '',
        atd: '',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'ADIDAS', 'E21', 'Mall Kelapa Gading', ''),
        createdBy: 'system-seed',
      },
      {
        planDate: today,
        week: 'W47',
        project: 'HUAWEI',
        pickup: 'CELLA',
        route: 'JKT-BDG',
        destination: 'DC Bandung Timur',
        colly: 46,
        qtyReq: 46,
        unitCharge: 'CDE',
        qtyAllocated: 0,
        actualUnit: '',
        noted: 'CONSOLE 2',
        remarks: 'Jam 08:00',
        vendorName: '',
        driverName: '',
        nopol: '',
        status: 'Contract',
        rit: 1,
        pic: '',
        atd: '',
        monthLabel: 'November',
        consoleGroup: 'CONSOLE 2',
        allocatedUnitId: null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'HUAWEI', 'CELLA', 'DC Bandung Timur', ''),
        createdBy: 'system-seed',
      },
      {
        planDate: today,
        week: 'W47',
        project: 'VINFAST',
        pickup: 'KIDZ',
        route: 'CKR-JKT',
        destination: 'Showroom Pluit',
        colly: 95,
        qtyReq: 95,
        unitCharge: 'WB',
        qtyAllocated: 0,
        actualUnit: '',
        noted: '',
        remarks: 'Jam 07:30',
        vendorName: '',
        driverName: '',
        nopol: '',
        status: 'Contract',
        rit: 1,
        pic: '',
        atd: '',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'VINFAST', 'KIDZ', 'Showroom Pluit', ''),
        createdBy: 'system-seed',
      },
      {
        planDate: today,
        week: 'W47',
        project: 'LNK',
        pickup: 'E21',
        route: 'TNG-SRG',
        destination: 'Serang Hub',
        colly: 20,
        qtyReq: 20,
        unitCharge: 'E-BV',
        qtyAllocated: 0,
        actualUnit: '',
        noted: '',
        remarks: 'Jam 09:30',
        vendorName: '',
        driverName: '',
        nopol: '',
        status: 'On-call',
        rit: 1,
        pic: '',
        atd: '',
        monthLabel: 'November',
        consoleGroup: '',
        allocatedUnitId: null,
        minKoliOverrideReason: '',
        duplicateKey: buildDuplicateKey(today, 'LNK', 'E21', 'Serang Hub', ''),
        createdBy: 'system-seed',
      },
    ]);
  }
}
