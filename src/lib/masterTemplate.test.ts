import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMasterTemplateSheets,
  parseMasterTemplateWorkbook,
} from './masterTemplate.ts';
import type { MasterDataBundle } from '../types/fleet.ts';

const baseMaster: Pick<
  MasterDataBundle,
  'vendors' | 'vendorAliases' | 'unitTypes' | 'unitTypeAliases'
> = {
  vendors: [
    { id: 1, name: 'Aulia', type: 'Kontrak', isActive: true, notes: '' },
    { id: 2, name: 'AB Cargo', type: 'Kontrak', isActive: true, notes: '' },
  ],
  vendorAliases: [
    { id: 1, alias: 'AB', vendorId: 2, vendorName: 'AB Cargo' },
    { id: 2, alias: 'AB CARGO', vendorId: 2, vendorName: 'AB Cargo' },
  ],
  unitTypes: [
    { id: 1, code: 'CDE', description: 'Engkel', defaultMinKoli: null },
    { id: 2, code: 'E-LT', description: 'Long', defaultMinKoli: 50 },
    { id: 3, code: 'WB', description: 'Wingbox', defaultMinKoli: null },
  ],
  unitTypeAliases: [
    { id: 1, alias: 'ELT', unitTypeCode: 'E-LT' },
    { id: 2, alias: 'CDE BAK', unitTypeCode: 'CDE' },
  ],
};

test('parseMasterTemplateWorkbook parses multi-sheet workbook with alias normalization', () => {
  const result = parseMasterTemplateWorkbook(
    [
      {
        name: 'Tipe Unit',
        rows: [
          {
            KODE_TIPE: 'fuso',
            KETERANGAN: 'Truk Fuso',
            DEFAULT_MIN_KOLI: '80',
            ALIAS: 'FUSO BOX, FS',
          },
        ],
      },
      {
        name: 'Vendor',
        rows: [
          {
            NAMA_VENDOR: 'Karya Logistics',
            TIPE: 'On-call',
            AKTIF: 'Ya',
            CATATAN: 'Partner baru',
            ALIAS: 'KARYA, KL',
          },
        ],
      },
      {
        name: 'Unit Armada',
        rows: [
          {
            NOPOL: 'b 1234 xyz',
            VENDOR: 'AB CARGO',
            TIPE_UNIT: 'eLT',
            NAMA_DRIVER: 'Budi',
            NO_HP_WA: '0812-3456-7890',
            MIN_KOLI: '50',
            BOLEH_GM: 'Ya',
            ON_CALL: 'Tidak',
            STATUS: 'aktif',
            CATATAN: 'Unit dari template',
          },
          {
            NOPOL: 'B 9999 KL',
            VENDOR: 'KARYA',
            TIPE_UNIT: 'FS',
            NAMA_DRIVER: 'Joko',
            NO_HP_WA: '081398765432',
            MIN_KOLI: '',
            BOLEH_GM: 'Tidak',
            ON_CALL: '',
            STATUS: 'maintenance',
            CATATAN: '',
          },
        ],
      },
      {
        name: 'Aturan Customer',
        rows: [
          {
            PROJECT: 'puma',
            PICKUP_DEFAULT: 'F14',
            RUTE: 'Jakarta, Bekasi',
            UNIT_DIIZINKAN: 'cde bak, eLT',
            UNIT_DILARANG: 'wb',
            VENDOR_PRIORITAS: 'AB',
            JAM_MUAT_DEFAULT: 'Jam 09:00',
            CATATAN: 'Aturan template',
          },
        ],
      },
    ],
    baseMaster
  );

  assert.equal(result.problemRows.length, 0);
  assert.equal(result.unitTypes.length, 1);
  assert.equal(result.unitTypes[0].code, 'FUSO');
  assert.deepEqual(result.unitTypes[0].aliases, ['FUSO BOX', 'FS']);

  assert.equal(result.vendors.length, 1);
  assert.equal(result.vendors[0].name, 'Karya Logistics');
  assert.equal(result.vendors[0].type, 'On-call');

  assert.equal(result.units.length, 2);
  assert.equal(result.units[0].nopol, 'B1234XYZ');
  assert.equal(result.units[0].vendorName, 'AB Cargo');
  assert.equal(result.units[0].unitType, 'E-LT');
  assert.equal(result.units[0].allowAsGm, true);
  assert.equal(result.units[0].minKoli, 50);

  // Second unit resolved cross-sheet vendor alias 'KARYA' -> 'Karya Logistics' and type alias 'FS' -> 'FUSO'
  assert.equal(result.units[1].vendorName, 'Karya Logistics');
  assert.equal(result.units[1].unitType, 'FUSO');
  assert.equal(result.units[1].isOnCall, true);
  assert.equal(result.units[1].status, 'maintenance');

  assert.equal(result.customers.length, 1);
  assert.equal(result.customers[0].name, 'PUMA');
  assert.deepEqual(result.customers[0].allowedUnitTypes, ['CDE', 'E-LT']);
  assert.deepEqual(result.customers[0].forbiddenUnitTypes, ['WB']);
  assert.equal(result.customers[0].priorityVendor, 'AB Cargo');
});

test('parseMasterTemplateWorkbook auto-detects single-sheet unit table and flags invalid rows', () => {
  const result = parseMasterTemplateWorkbook(
    [
      {
        name: 'Sheet1',
        rows: [
          {
            NOPOL: 'B 8888 AA',
            VENDOR: 'Aulia',
            TIPE_UNIT: 'CDE',
            NAMA_DRIVER: 'Rudi',
            NO_HP_WA: '0811223344',
            MIN_KOLI: '',
          },
          {
            NOPOL: '',
            VENDOR: 'VendorAsing',
            TIPE_UNIT: 'TIDAKADA',
            MIN_KOLI: '-5',
          },
        ],
      },
    ],
    baseMaster
  );

  assert.equal(result.units.length, 1);
  assert.equal(result.units[0].nopol, 'B8888AA');
  assert.equal(result.problemRows.length, 1);
  assert.equal(result.problemRows[0].issues.length, 4);
});

test('buildMasterTemplateSheets generates blank and current master sheets', () => {
  const blank = buildMasterTemplateSheets('blank');
  assert.ok(blank.vendors.length >= 1);
  assert.ok(blank.unitTypes.length >= 1);
  assert.ok(blank.units.length >= 1);
  assert.ok(blank.customers.length >= 1);

  const current = buildMasterTemplateSheets('current', {
    ...baseMaster,
    units: [
      {
        id: 10,
        nopol: 'B9734TXS',
        driverName: 'Hendra',
        driverPhone: '0812345',
        vendorId: 1,
        vendorName: 'Aulia',
        vendorType: 'Kontrak',
        unitType: 'CDE',
        status: 'aktif',
        minKoli: null,
        allowAsGm: false,
        isOnCall: false,
        notes: 'ok',
      },
    ],
    customers: [
      {
        id: 1,
        name: 'NIKE',
        defaultPickup: 'F14',
        routes: ['JKT'],
        allowedUnitTypes: ['CDE'],
        forbiddenUnitTypes: ['WB'],
        priorityVendor: 'Aulia',
        defaultLoadingTime: 'Jam 08:00',
        notes: '',
      },
    ],
    importTemplates: [],
  });
  assert.equal(current.units[0].NOPOL, 'B9734TXS');
  assert.equal(current.units[0].NO_HP_WA, '0812345');
  assert.equal(current.customers[0].PROJECT, 'NIKE');
});
