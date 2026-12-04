import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('planner'), // 'admin' | 'planner' | 'viewer'
  passwordHash: text('password_hash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendors = pgTable('vendors', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  type: text('type').notNull().default('Kontrak'), // 'Kontrak' | 'On-call'
  isActive: boolean('is_active').notNull().default(true),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vendorAliases = pgTable('vendor_aliases', {
  id: serial('id').primaryKey(),
  alias: text('alias').notNull().unique(),
  vendorId: integer('vendor_id')
    .references(() => vendors.id, { onDelete: 'cascade' })
    .notNull(),
});

export const unitTypes = pgTable('unit_types', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description').notNull().default(''),
  defaultMinKoli: integer('default_min_koli'),
});

export const unitTypeAliases = pgTable('unit_type_aliases', {
  id: serial('id').primaryKey(),
  alias: text('alias').notNull().unique(),
  unitTypeCode: text('unit_type_code').notNull(),
});

export const units = pgTable('units', {
  id: serial('id').primaryKey(),
  nopol: text('nopol').notNull().unique(),
  driverName: text('driver_name').notNull().default(''),
  driverPhone: text('driver_phone').notNull().default(''),
  vendorId: integer('vendor_id')
    .references(() => vendors.id, { onDelete: 'cascade' })
    .notNull(),
  unitType: text('unit_type').notNull(),
  status: text('status').notNull().default('aktif'), // 'aktif' | 'maintenance'
  minKoli: integer('min_koli'),
  allowAsGm: boolean('allow_as_gm').notNull().default(false),
  isOnCall: boolean('is_on_call').notNull().default(false),
  notes: text('notes').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  defaultPickup: text('default_pickup').notNull().default(''),
  routes: jsonb('routes').$type<string[]>().notNull().default([]),
  allowedUnitTypes: jsonb('allowed_unit_types').$type<string[]>().notNull().default([]),
  forbiddenUnitTypes: jsonb('forbidden_unit_types').$type<string[]>().notNull().default([]),
  priorityVendor: text('priority_vendor').notNull().default(''),
  defaultLoadingTime: text('default_loading_time').notNull().default(''),
  notes: text('notes').notNull().default(''),
});

export const importTemplates = pgTable('import_templates', {
  id: serial('id').primaryKey(),
  customerName: text('customer_name').notNull().unique(),
  sheetName: text('sheet_name').notNull().default('Data Plan All'),
  columnMap: jsonb('column_map').$type<Record<string, string>>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  planDate: text('plan_date').notNull(), // YYYY-MM-DD
  deliveryDate: text('delivery_date').notNull().default(''), // YYYY-MM-DD
  week: text('week').notNull().default(''),
  project: text('project').notNull(),
  pickup: text('pickup').notNull().default(''),
  route: text('route').notNull().default(''),
  destination: text('destination').notNull(),
  colly: integer('colly').notNull().default(0),
  qtyReq: integer('qty_req').notNull().default(0),
  unitCharge: text('unit_charge').notNull().default(''),
  qtyAllocated: integer('qty_allocated').notNull().default(0),
  actualUnit: text('actual_unit').notNull().default(''),
  noted: text('noted').notNull().default(''),
  remarks: text('remarks').notNull().default(''),
  vendorName: text('vendor_name').notNull().default(''),
  driverName: text('driver_name').notNull().default(''),
  driverPhone: text('driver_phone').notNull().default(''),
  nopol: text('nopol').notNull().default(''),
  status: text('status').notNull().default('Contract'), // Contract | On-call | Dedicated | DSV | Reroute
  rit: integer('rit').notNull().default(1),
  pic: text('pic').notNull().default(''),
  atd: text('atd').notNull().default(''),
  monthLabel: text('month_label').notNull().default(''),
  consoleGroup: text('console_group').notNull().default(''),
  allocatedUnitId: integer('allocated_unit_id').references(() => units.id, {
    onDelete: 'set null',
  }),
  minKoliOverrideReason: text('min_koli_override_reason').notNull().default(''),
  duplicateKey: text('duplicate_key').notNull(),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const shareLinks = pgTable('share_links', {
  id: serial('id').primaryKey(),
  token: text('token').notNull().unique(),
  planDate: text('plan_date').notNull(),
  createdBy: text('created_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
