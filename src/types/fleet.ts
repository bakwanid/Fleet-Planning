export type UserRole = 'admin' | 'planner' | 'viewer';

export interface AppUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface Vendor {
  id: number;
  name: string;
  type: 'Kontrak' | 'On-call';
  isActive: boolean;
  notes: string;
}

export interface VendorAlias {
  id: number;
  alias: string;
  vendorId: number;
  vendorName?: string;
}

export interface UnitType {
  id: number;
  code: string;
  description: string;
  defaultMinKoli: number | null;
}

export interface UnitTypeAlias {
  id: number;
  alias: string;
  unitTypeCode: string;
}

export interface FleetUnit {
  id: number;
  nopol: string;
  driverName: string;
  driverPhone: string;
  vendorId: number;
  vendorName?: string;
  vendorType?: 'Kontrak' | 'On-call';
  unitType: string;
  status: 'aktif' | 'maintenance';
  minKoli: number | null;
  allowAsGm: boolean;
  isOnCall: boolean;
  notes: string;
}

export interface CustomerRule {
  id: number;
  name: string;
  defaultPickup: string;
  routes: string[];
  allowedUnitTypes: string[];
  forbiddenUnitTypes: string[];
  priorityVendor: string;
  defaultLoadingTime: string;
  notes: string;
}

export interface ImportTemplate {
  id: number;
  customerName: string;
  sheetName: string;
  columnMap: Record<string, string>;
}

export type TripStatus = 'Contract' | 'On-call' | 'Dedicated' | 'DSV' | 'Reroute';

export interface FleetOrder {
  id: number;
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
  allocatedUnitId: number | null;
  minKoliOverrideReason: string;
  duplicateKey: string;
  createdBy: string;
}

export interface MasterDataBundle {
  vendors: Vendor[];
  vendorAliases: VendorAlias[];
  unitTypes: UnitType[];
  unitTypeAliases: UnitTypeAlias[];
  units: FleetUnit[];
  customers: CustomerRule[];
  importTemplates: ImportTemplate[];
}
