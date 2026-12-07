import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterFleetUnit,
  filterOrdersList,
  getDistinctPickups,
  getDistinctProjects,
} from './searchFilters';
import type { FleetOrder, FleetUnit } from '../types/fleet';

function makeOrder(overrides: Partial<FleetOrder>): FleetOrder {
  return {
    id: 1,
    planDate: '2026-12-06',
    deliveryDate: '2026-12-06',
    week: 'W49',
    project: 'NIKE',
    pickup: 'F14',
    route: 'JKT-BDG',
    destination: 'Paris Van Java Bandung',
    colly: 35,
    qtyReq: 35,
    unitCharge: 'CDE',
    qtyAllocated: 0,
    actualUnit: '',
    noted: '',
    remarks: 'Jam 08:00',
    vendorName: '',
    driverName: '',
    driverPhone: '',
    nopol: '',
    status: 'Contract',
    rit: 1,
    pic: 'Planner',
    atd: '',
    monthLabel: 'Desember',
    consoleGroup: '',
    allocatedUnitId: null,
    minKoliOverrideReason: '',
    duplicateKey: 'k1',
    createdBy: 'qa',
    ...overrides,
  };
}

function makeUnit(overrides: Partial<FleetUnit>): FleetUnit {
  return {
    id: 10,
    nopol: 'B9011UXS',
    driverName: 'Teguh Iman',
    driverPhone: '08123456789',
    vendorId: 1,
    vendorName: 'Primex',
    vendorType: 'Kontrak',
    unitType: 'CDE',
    status: 'aktif',
    minKoli: null,
    allowAsGm: true,
    isOnCall: false,
    notes: '',
    ...overrides,
  };
}

describe('searchFilters', () => {
  it('filters orders by project, pickup, allocation status, trip status, and free-text query', () => {
    const orders = [
      makeOrder({
        id: 1,
        project: 'NIKE',
        pickup: 'F14',
        destination: 'Grand Indonesia',
        nopol: 'B9011UXS',
        allocatedUnitId: 10,
        driverName: 'Teguh Iman',
        status: 'Contract',
      }),
      makeOrder({
        id: 2,
        project: 'ADIDAS',
        pickup: 'E21',
        destination: 'Summarecon Bekasi',
        nopol: '',
        allocatedUnitId: null,
        status: 'On-call',
        noted: 'Urgent toko buka',
      }),
      makeOrder({
        id: 3,
        project: 'NIKE',
        pickup: 'CELLA',
        destination: 'AEON BSD',
        nopol: '',
        allocatedUnitId: null,
        status: 'Contract',
      }),
    ];

    assert.deepEqual(getDistinctPickups(orders), ['CELLA', 'E21', 'F14']);
    assert.deepEqual(getDistinctProjects(orders), ['ADIDAS', 'NIKE']);

    assert.equal(filterOrdersList(orders, { project: 'NIKE' }).length, 2);
    assert.equal(filterOrdersList(orders, { pickup: 'E21' }).length, 1);
    assert.equal(filterOrdersList(orders, { allocationOrStatus: 'allocated' }).length, 1);
    assert.equal(filterOrdersList(orders, { allocationOrStatus: 'unallocated' }).length, 2);
    assert.equal(filterOrdersList(orders, { allocationOrStatus: 'On-call' }).length, 1);

    const byDriver = filterOrdersList(orders, { query: 'teguh' });
    assert.deepEqual(
      byDriver.map((o) => o.id),
      [1]
    );

    const byNote = filterOrdersList(orders, { query: 'urgent' });
    assert.deepEqual(
      byNote.map((o) => o.id),
      [2]
    );
  });

  it('filters fleet units by contract/on-call type and unit or allocated-order search terms', () => {
    const contractUnit = makeUnit({
      id: 10,
      nopol: 'B9011UXS',
      vendorName: 'Primex',
      unitType: 'CDE',
      driverName: 'Teguh Iman',
    });
    const onCallUnit = makeUnit({
      id: 20,
      nopol: 'B9999XYZ',
      vendorName: 'Medali',
      vendorType: 'On-call',
      unitType: 'E-LT',
      driverName: 'Rizky',
      isOnCall: true,
    });
    const allocatedOrders = [
      makeOrder({
        id: 1,
        project: 'VINFAST',
        pickup: 'KIDZ',
        destination: 'Hub Karawang',
        allocatedUnitId: 10,
        nopol: 'B9011UXS',
      }),
    ];

    assert.equal(
      filterFleetUnit(contractUnit, allocatedOrders, { typeFilter: 'kontrak', query: '' }),
      true
    );
    assert.equal(
      filterFleetUnit(onCallUnit, [], { typeFilter: 'kontrak', query: '' }),
      false
    );
    assert.equal(
      filterFleetUnit(contractUnit, allocatedOrders, { typeFilter: 'all', query: 'karawang' }),
      true
    );
    assert.equal(
      filterFleetUnit(contractUnit, allocatedOrders, { typeFilter: 'all', query: 'vinfast' }),
      true
    );
    assert.equal(
      filterFleetUnit(onCallUnit, [], { typeFilter: 'oncall', query: 'e-lt' }),
      true
    );
    assert.equal(
      filterFleetUnit(onCallUnit, [], { typeFilter: 'oncall', query: 'primex' }),
      false
    );
  });
});
