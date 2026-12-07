import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManualDestination,
  extractUnitAutofillFields,
  findUnitByDriverInput,
  findUnitByNopolInput,
  formatMultidropNote,
  resizeMultidropDestinations,
  searchUnitSuggestions,
} from './manualOrderHelpers';
import type { FleetUnit } from '../types/fleet';

const sampleUnits: FleetUnit[] = [
  {
    id: 1,
    nopol: 'B9123XYZ',
    driverName: 'Budi Santoso',
    driverPhone: '081234567890',
    vendorId: 10,
    vendorName: 'AB Cargo',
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
    nopol: 'B8800OCL',
    driverName: 'Agus Wijaya',
    driverPhone: '085611112222',
    vendorId: 11,
    vendorName: 'OnCall Express',
    vendorType: 'On-call',
    unitType: 'E-BV',
    status: 'aktif',
    minKoli: 30,
    allowAsGm: true,
    isOnCall: true,
    notes: '',
  },
  {
    id: 3,
    nopol: 'B4455MNT',
    driverName: 'Agus Pratama',
    driverPhone: '081900001111',
    vendorId: 10,
    vendorName: 'AB Cargo',
    vendorType: 'Kontrak',
    unitType: 'E-LT',
    status: 'maintenance',
    minKoli: 50,
    allowAsGm: false,
    isOnCall: false,
    notes: '',
  },
];

describe('manualOrderHelpers - multidrop', () => {
  it('resizes multidrop destination slots while preserving existing inputs', () => {
    const step1 = resizeMultidropDestinations([], 3);
    assert.deepEqual(step1, ['', '', '']);

    const filled = ['Toko A', 'Toko B', 'Toko C'];
    assert.deepEqual(resizeMultidropDestinations(filled, 5), [
      'Toko A',
      'Toko B',
      'Toko C',
      '',
      '',
    ]);
    assert.deepEqual(resizeMultidropDestinations(filled, 2), [
      'Toko A',
      'Toko B',
    ]);
    assert.deepEqual(resizeMultidropDestinations(filled, 0), []);
  });

  it('builds single and multidrop destinations and validates empty stops', () => {
    const singleMissing = buildManualDestination('  ', [], 0);
    assert.ok(singleMissing.error);

    const singleOk = buildManualDestination('  Grand Indonesia  ', [], 0);
    assert.equal(singleOk.error, null);
    assert.equal(singleOk.destination, 'Grand Indonesia');
    assert.equal(singleOk.dropCount, 1);

    const multiMissing = buildManualDestination('', ['Toko A', ' ', 'Toko C'], 3);
    assert.ok(multiMissing.error);

    const multiOnlyStops = buildManualDestination(
      '',
      ['Toko A', 'Toko B', 'Toko C'],
      3
    );
    assert.equal(multiOnlyStops.error, null);
    assert.equal(multiOnlyStops.destination, 'Toko A / Toko B / Toko C');
    assert.equal(multiOnlyStops.dropCount, 3);

    const multiWithMain = buildManualDestination(
      'Jabodetabek',
      ['Toko A', 'Toko B', 'Toko C'],
      3
    );
    assert.equal(multiWithMain.error, null);
    assert.equal(
      multiWithMain.destination,
      'Jabodetabek (Toko A / Toko B / Toko C)'
    );
  });

  it('formats multidrop note without duplicating existing multidrop text', () => {
    assert.equal(formatMultidropNote('', 1), '');
    assert.equal(formatMultidropNote('', 3), 'Multidrop 3 titik');
    assert.equal(
      formatMultidropNote('CONSOLE 1', 3),
      'CONSOLE 1 · Multidrop 3 titik'
    );
    assert.equal(
      formatMultidropNote('Multidrop khusus pagi', 3),
      'Multidrop khusus pagi'
    );
  });
});

describe('manualOrderHelpers - unit auto-fill', () => {
  it('matches unit by normalized nopol regardless of spaces or case', () => {
    const found = findUnitByNopolInput(' b 9123 xyz ', sampleUnits);
    assert.equal(found?.id, 1);
    assert.equal(findUnitByNopolInput('B9999ZZZ', sampleUnits), null);
  });

  it('matches unit by exact driver name or unique partial name on blur', () => {
    const exact = findUnitByDriverInput('budi santoso', sampleUnits);
    assert.equal(exact?.nopol, 'B9123XYZ');

    // Ambiguous partial "Agus" matches both Agus Wijaya and Agus Pratama -> null
    assert.equal(findUnitByDriverInput('Agus', sampleUnits, true), null);

    // Unique partial "Budi" matches Budi Santoso when allowUniquePartial=true
    const unique = findUnitByDriverInput('Budi', sampleUnits, true);
    assert.equal(unique?.nopol, 'B9123XYZ');
  });

  it('extracts all unit autofill fields including Contract vs On-call status', () => {
    assert.deepEqual(extractUnitAutofillFields(sampleUnits[0]), {
      nopol: 'B9123XYZ',
      vendorName: 'AB Cargo',
      actualUnit: 'CDE',
      driverName: 'Budi Santoso',
      driverPhone: '081234567890',
      status: 'Contract',
    });

    assert.deepEqual(extractUnitAutofillFields(sampleUnits[1]), {
      nopol: 'B8800OCL',
      vendorName: 'OnCall Express',
      actualUnit: 'E-BV',
      driverName: 'Agus Wijaya',
      driverPhone: '085611112222',
      status: 'On-call',
    });
  });

  it('returns sorted unit suggestions with aktif units before maintenance', () => {
    const suggestions = searchUnitSuggestions('Agus', sampleUnits, 'driver');
    assert.equal(suggestions.length, 2);
    assert.equal(suggestions[0].status, 'aktif');
    assert.equal(suggestions[1].status, 'maintenance');
  });
});
