import type { FleetOrder, FleetUnit } from '../types/fleet';

export type OrderAllocationFilter =
  | 'all'
  | 'allocated'
  | 'unallocated'
  | 'Contract'
  | 'On-call'
  | 'Dedicated'
  | 'DSV'
  | 'Reroute';

export interface OrderFilterCriteria {
  query?: string;
  project?: string;
  pickup?: string;
  allocationOrStatus?: OrderAllocationFilter;
}

export interface FleetUnitFilterCriteria {
  typeFilter?: 'all' | 'kontrak' | 'oncall';
  query?: string;
}

export function getDistinctPickups(orders: Pick<FleetOrder, 'pickup'>[]): string[] {
  const set = new Set<string>();
  for (const o of orders) {
    const val = (o.pickup || '').trim();
    if (val) set.add(val);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function getDistinctProjects(orders: Pick<FleetOrder, 'project'>[]): string[] {
  const set = new Set<string>();
  for (const o of orders) {
    const val = (o.project || '').trim();
    if (val) set.add(val);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function filterOrdersList(
  orders: FleetOrder[],
  criteria: OrderFilterCriteria
): FleetOrder[] {
  const q = (criteria.query || '').trim().toLowerCase();
  const project = (criteria.project || '').trim();
  const pickup = (criteria.pickup || '').trim();
  const allocFilter = criteria.allocationOrStatus || 'all';

  return orders.filter((o) => {
    if (project && o.project !== project) return false;
    if (pickup && (o.pickup || '').trim() !== pickup) return false;

    const isAllocated = Boolean(o.allocatedUnitId || o.nopol);
    if (allocFilter === 'allocated' && !isAllocated) return false;
    if (allocFilter === 'unallocated' && isAllocated) return false;
    if (
      allocFilter !== 'all' &&
      allocFilter !== 'allocated' &&
      allocFilter !== 'unallocated' &&
      o.status !== allocFilter
    ) {
      return false;
    }

    if (q) {
      const haystack = [
        o.project,
        o.pickup,
        o.route,
        o.destination,
        o.unitCharge,
        o.actualUnit,
        o.vendorName,
        o.nopol,
        o.driverName,
        o.driverPhone,
        o.status,
        o.consoleGroup,
        o.noted,
        o.remarks,
        o.deliveryDate,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function filterFleetUnit(
  unit: FleetUnit,
  unitOrders: FleetOrder[],
  criteria: FleetUnitFilterCriteria
): boolean {
  const typeFilter = criteria.typeFilter || 'all';
  const isOnCall = unit.isOnCall || unit.vendorType === 'On-call';
  if (typeFilter === 'kontrak' && isOnCall) return false;
  if (typeFilter === 'oncall' && !isOnCall) return false;

  const q = (criteria.query || '').trim().toLowerCase();
  if (!q) return true;

  const orderTerms = unitOrders.flatMap((o) => [
    o.project,
    o.pickup,
    o.destination,
    o.route,
    o.driverName,
    o.driverPhone,
    o.consoleGroup,
    o.remarks,
  ]);

  const haystack = [
    unit.nopol,
    unit.vendorName,
    unit.unitType,
    unit.driverName,
    unit.driverPhone,
    unit.status,
    unit.notes,
    isOnCall ? 'on-call oncall' : 'kontrak contract',
    ...orderTerms,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return haystack.includes(q);
}
