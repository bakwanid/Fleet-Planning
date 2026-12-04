import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPeriodBreakdown,
  computeDashboardPeriodRange,
  filterOrdersForDashboardExport,
  formatUtilizationPercent,
  getMondaySundayRange,
} from './dashboardPeriod';
import type { FleetOrder } from '../types/fleet';

function makeOrder(overrides: Partial<FleetOrder>): FleetOrder {
  return {
    id: 1,
    planDate: '2026-12-04',
    deliveryDate: '2026-12-04',
    week: 'W49',
    project: 'NIKE',
    pickup: 'F14',
    route: 'JKT-BDG',
    destination: 'Bandung',
    colly: 30,
    qtyReq: 30,
    unitCharge: 'E-BV',
    qtyAllocated: 30,
    actualUnit: 'E-BV',
    noted: '',
    remarks: '08:00',
    vendorName: 'AB CARGO',
    driverName: 'Budi',
    driverPhone: '08123456789',
    nopol: 'B1234XYZ',
    status: 'Contract',
    rit: 1,
    pic: 'Planner',
    atd: '',
    monthLabel: '',
    consoleGroup: '',
    allocatedUnitId: 10,
    minKoliOverrideReason: '',
    duplicateKey: 'k1',
    createdBy: 'qa',
    ...overrides,
  };
}

describe('dashboardPeriod', () => {
  it('computes Monday-Sunday range and ISO week cleanly across month boundaries', () => {
    const res = getMondaySundayRange('2026-12-04'); // Friday
    assert.equal(res.startDate, '2026-11-30');
    assert.equal(res.endDate, '2026-12-06');
    assert.equal(res.isoWeek, '2026-W49');

    const sun = getMondaySundayRange('2026-12-06'); // Sunday
    assert.equal(sun.startDate, '2026-11-30');
    assert.equal(sun.endDate, '2026-12-06');
    assert.equal(sun.isoWeek, '2026-W49');
  });

  it('computes daily, weekly, monthly (including leap year Feb), and yearly ranges', () => {
    const daily = computeDashboardPeriodRange('daily', {
      dailyDate: '2026-12-04',
      weeklyDate: '2026-12-04',
      year: 2026,
      monthNum: 12,
      customStart: '2026-12-01',
      customEnd: '2026-12-31',
    });
    assert.equal(daily.startDate, '2026-12-04');
    assert.equal(daily.endDate, '2026-12-04');
    assert.equal(daily.fileSuffix, 'Harian-2026-12-04');
    assert.equal(daily.breakdownGranularity, 'daily');

    const weekly = computeDashboardPeriodRange('weekly', {
      dailyDate: '2026-12-04',
      weeklyDate: '2026-12-04',
      year: 2026,
      monthNum: 12,
      customStart: '2026-12-01',
      customEnd: '2026-12-31',
    });
    assert.equal(weekly.startDate, '2026-11-30');
    assert.equal(weekly.endDate, '2026-12-06');
    assert.equal(weekly.fileSuffix, 'Mingguan-2026-W49');
    assert.equal(weekly.breakdownGranularity, 'daily');

    const febLeap = computeDashboardPeriodRange('monthly', {
      dailyDate: '2024-02-10',
      weeklyDate: '2024-02-10',
      year: 2024,
      monthNum: 2,
      customStart: '',
      customEnd: '',
    });
    assert.equal(febLeap.startDate, '2024-02-01');
    assert.equal(febLeap.endDate, '2024-02-29');
    assert.equal(febLeap.fileSuffix, 'Bulanan-2024-02');
    assert.equal(febLeap.breakdownGranularity, 'weekly');

    const yearly = computeDashboardPeriodRange('yearly', {
      dailyDate: '2026-12-04',
      weeklyDate: '2026-12-04',
      year: 2026,
      monthNum: 12,
      customStart: '',
      customEnd: '',
    });
    assert.equal(yearly.startDate, '2026-01-01');
    assert.equal(yearly.endDate, '2026-12-31');
    assert.equal(yearly.fileSuffix, 'Tahunan-2026');
    assert.equal(yearly.breakdownGranularity, 'monthly');
  });

  it('filters exported orders identically to dashboard summary rules', () => {
    const orders = [
      makeOrder({ id: 1, project: 'NIKE', actualUnit: 'eBV', status: 'Contract' }),
      makeOrder({ id: 2, project: 'MAA', actualUnit: 'E-LT', status: 'On-call', vendorName: 'Aulia' }),
    ];

    const filtered = filterOrdersForDashboardExport(orders, {
      project: 'NIKE',
      unitType: 'E-BV',
      status: 'Contract',
    });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 1);
  });

  it('aggregates orders into daily, weekly, and monthly period breakdown rows', () => {
    const orders = [
      makeOrder({
        id: 1,
        planDate: '2026-01-10',
        colly: 35,
        nopol: 'B1111AA',
        allocatedUnitId: 1,
        rit: 1,
        status: 'Contract',
      }),
      makeOrder({
        id: 2,
        planDate: '2026-01-10',
        colly: 15,
        nopol: 'B1111AA',
        allocatedUnitId: 1,
        rit: 1, // console same rit
        status: 'Contract',
      }),
      makeOrder({
        id: 3,
        planDate: '2026-02-14',
        colly: 40,
        nopol: 'B2222BB',
        allocatedUnitId: 2,
        rit: 1,
        status: 'On-call',
      }),
      makeOrder({
        id: 4,
        planDate: '2026-02-15',
        colly: 20,
        nopol: '',
        allocatedUnitId: null,
        rit: 1,
        status: 'Contract',
      }),
    ];

    const monthly = buildPeriodBreakdown(orders, 'monthly');
    assert.equal(monthly.length, 2);
    assert.deepEqual(monthly[0], {
      periodKey: '2026-01',
      periodLabel: 'Januari 2026',
      orderCount: 2,
      allocatedCount: 2,
      unallocatedCount: 0,
      ritCount: 1,
      contractTripCount: 1,
      onCallTripCount: 0,
      totalKoli: 50,
    });
    assert.deepEqual(monthly[1], {
      periodKey: '2026-02',
      periodLabel: 'Februari 2026',
      orderCount: 2,
      allocatedCount: 1,
      unallocatedCount: 1,
      ritCount: 1,
      contractTripCount: 0,
      onCallTripCount: 1,
      totalKoli: 60,
    });

    const daily = buildPeriodBreakdown(orders, 'daily');
    assert.equal(daily.length, 3);
    assert.equal(daily[0].periodKey, '2026-01-10');
    assert.equal(daily[0].ritCount, 1);

    assert.equal(formatUtilizationPercent(15, 30), '50.0%');
    assert.equal(formatUtilizationPercent(1, 0), '0.0%');
  });
});
