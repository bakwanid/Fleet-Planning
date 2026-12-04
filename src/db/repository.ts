import crypto from 'node:crypto';
import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from './index.ts';
import {
  customers,
  importTemplates,
  orders,
  shareLinks,
  unitTypeAliases,
  unitTypes,
  units,
  vendorAliases,
  vendors,
} from './schema.ts';
import {
  aggregateProjectPieData,
  buildDuplicateKey,
  computeCopiedDeliveryDate,
  extractConsoleGroup,
  normalizeNopol,
  normalizeUnitType,
  validateMinimumKoli,
  type ProjectAllocationSlice,
} from '../lib/fleetRules.ts';
import type {
  CustomerRule,
  FleetOrder,
  FleetUnit,
  ImportTemplate,
  MasterDataBundle,
  TripStatus,
  UnitType,
  UnitTypeAlias,
  Vendor,
  VendorAlias,
} from '../types/fleet.ts';

export async function getMasterDataBundle(): Promise<MasterDataBundle> {
  try {
    const [
      vendorRows,
      vendorAliasRows,
      unitTypeRows,
      unitTypeAliasRows,
      unitRows,
      customerRows,
      templateRows,
    ] = await Promise.all([
      db.select().from(vendors).orderBy(asc(vendors.type), asc(vendors.name)),
      db.select().from(vendorAliases).orderBy(asc(vendorAliases.alias)),
      db.select().from(unitTypes).orderBy(asc(unitTypes.code)),
      db.select().from(unitTypeAliases).orderBy(asc(unitTypeAliases.alias)),
      db.select().from(units).orderBy(asc(units.isOnCall), asc(units.nopol)),
      db.select().from(customers).orderBy(asc(customers.name)),
      db.select().from(importTemplates).orderBy(asc(importTemplates.customerName)),
    ]);

    const vendorMap = new Map(vendorRows.map((v) => [v.id, v]));

    return {
      vendors: vendorRows.map((v) => ({
        id: v.id,
        name: v.name,
        type: v.type as 'Kontrak' | 'On-call',
        isActive: v.isActive,
        notes: v.notes,
      })),
      vendorAliases: vendorAliasRows.map((a) => ({
        id: a.id,
        alias: a.alias,
        vendorId: a.vendorId,
        vendorName: vendorMap.get(a.vendorId)?.name || '',
      })),
      unitTypes: unitTypeRows.map((t) => ({
        id: t.id,
        code: t.code,
        description: t.description,
        defaultMinKoli: t.defaultMinKoli,
      })),
      unitTypeAliases: unitTypeAliasRows.map((a) => ({
        id: a.id,
        alias: a.alias,
        unitTypeCode: a.unitTypeCode,
      })),
      units: unitRows.map((u) => {
        const ven = vendorMap.get(u.vendorId);
        return {
          id: u.id,
          nopol: u.nopol,
          driverName: u.driverName,
          driverPhone: u.driverPhone || '',
          vendorId: u.vendorId,
          vendorName: ven?.name || '',
          vendorType: (ven?.type as 'Kontrak' | 'On-call') || 'Kontrak',
          unitType: u.unitType,
          status: u.status as 'aktif' | 'maintenance',
          minKoli: u.minKoli,
          allowAsGm: u.allowAsGm,
          isOnCall: u.isOnCall,
          notes: u.notes,
        };
      }),
      customers: customerRows.map((c) => ({
        id: c.id,
        name: c.name,
        defaultPickup: c.defaultPickup,
        routes: c.routes || [],
        allowedUnitTypes: c.allowedUnitTypes || [],
        forbiddenUnitTypes: c.forbiddenUnitTypes || [],
        priorityVendor: c.priorityVendor,
        defaultLoadingTime: c.defaultLoadingTime,
        notes: c.notes,
      })),
      importTemplates: templateRows.map((t) => ({
        id: t.id,
        customerName: t.customerName,
        sheetName: t.sheetName,
        columnMap: t.columnMap,
      })),
    };
  } catch (error) {
    console.error('Database query failed in getMasterDataBundle:', error);
    throw new Error('Gagal memuat master data armada.', { cause: error });
  }
}

export async function upsertVendor(data: Omit<Vendor, 'id'> & { id?: number }): Promise<Vendor> {
  try {
    if (data.id) {
      const updated = await db
        .update(vendors)
        .set({
          name: data.name.trim(),
          type: data.type,
          isActive: data.isActive,
          notes: data.notes ?? '',
        })
        .where(eq(vendors.id, data.id))
        .returning();
      return {
        ...updated[0],
        type: updated[0].type as 'Kontrak' | 'On-call',
      };
    }
    const inserted = await db
      .insert(vendors)
      .values({
        name: data.name.trim(),
        type: data.type,
        isActive: data.isActive,
        notes: data.notes ?? '',
      })
      .returning();
    return {
      ...inserted[0],
      type: inserted[0].type as 'Kontrak' | 'On-call',
    };
  } catch (error) {
    console.error('Database error in upsertVendor:', error);
    throw new Error('Gagal menyimpan data vendor.', { cause: error });
  }
}

export async function deleteVendor(id: number): Promise<void> {
  try {
    const deleted = await db.delete(vendors).where(eq(vendors.id, id)).returning();
    if (!deleted[0]) {
      throw new Error('Vendor tidak ditemukan.');
    }
  } catch (error) {
    console.error('Database error in deleteVendor:', error);
    throw new Error(
      error instanceof Error && error.message === 'Vendor tidak ditemukan.'
        ? error.message
        : 'Gagal menghapus vendor.',
      { cause: error }
    );
  }
}

export async function addVendorAlias(alias: string, vendorId: number): Promise<VendorAlias> {
  try {
    const inserted = await db
      .insert(vendorAliases)
      .values({ alias: alias.trim().toUpperCase(), vendorId })
      .onConflictDoUpdate({
        target: vendorAliases.alias,
        set: { vendorId },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database error in addVendorAlias:', error);
    throw new Error('Gagal menyimpan alias vendor.', { cause: error });
  }
}

export async function deleteVendorAlias(id: number): Promise<void> {
  try {
    await db.delete(vendorAliases).where(eq(vendorAliases.id, id));
  } catch (error) {
    console.error('Database error in deleteVendorAlias:', error);
    throw new Error('Gagal menghapus alias vendor.', { cause: error });
  }
}

export async function addUnitType(data: Omit<UnitType, 'id'>): Promise<UnitType> {
  try {
    const inserted = await db
      .insert(unitTypes)
      .values({
        code: data.code.trim().toUpperCase(),
        description: data.description.trim(),
        defaultMinKoli: data.defaultMinKoli ?? null,
      })
      .onConflictDoUpdate({
        target: unitTypes.code,
        set: {
          description: data.description.trim(),
          defaultMinKoli: data.defaultMinKoli ?? null,
        },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database error in addUnitType:', error);
    throw new Error('Gagal menyimpan tipe unit.', { cause: error });
  }
}

export async function deleteUnitType(id: number): Promise<void> {
  try {
    const existing = await db.select().from(unitTypes).where(eq(unitTypes.id, id));
    if (!existing[0]) {
      throw new Error('Tipe unit tidak ditemukan.');
    }
    await db
      .delete(unitTypeAliases)
      .where(eq(unitTypeAliases.unitTypeCode, existing[0].code));
    await db.delete(unitTypes).where(eq(unitTypes.id, id));
  } catch (error) {
    console.error('Database error in deleteUnitType:', error);
    throw new Error(
      error instanceof Error && error.message === 'Tipe unit tidak ditemukan.'
        ? error.message
        : 'Gagal menghapus tipe unit.',
      { cause: error }
    );
  }
}

export async function addUnitTypeAlias(
  alias: string,
  unitTypeCode: string
): Promise<UnitTypeAlias> {
  try {
    const inserted = await db
      .insert(unitTypeAliases)
      .values({
        alias: alias.trim().toUpperCase(),
        unitTypeCode: unitTypeCode.trim().toUpperCase(),
      })
      .onConflictDoUpdate({
        target: unitTypeAliases.alias,
        set: { unitTypeCode: unitTypeCode.trim().toUpperCase() },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database error in addUnitTypeAlias:', error);
    throw new Error('Gagal menyimpan alias tipe unit.', { cause: error });
  }
}

export async function deleteUnitTypeAlias(id: number): Promise<void> {
  try {
    await db.delete(unitTypeAliases).where(eq(unitTypeAliases.id, id));
  } catch (error) {
    console.error('Database error in deleteUnitTypeAlias:', error);
    throw new Error('Gagal menghapus alias tipe unit.', { cause: error });
  }
}

export async function upsertUnit(
  data: Omit<FleetUnit, 'id' | 'vendorName' | 'vendorType'> & { id?: number }
): Promise<FleetUnit> {
  try {
    const cleanNopol = normalizeNopol(data.nopol);
    if (!cleanNopol) {
      throw new Error('Nopol unit wajib diisi.');
    }
    const cleanType = normalizeUnitType(data.unitType);

    if (data.id) {
      const updated = await db
        .update(units)
        .set({
          nopol: cleanNopol,
          driverName: data.driverName.trim(),
          driverPhone: (data.driverPhone || '').trim(),
          vendorId: data.vendorId,
          unitType: cleanType,
          status: data.status,
          minKoli: data.minKoli ?? null,
          allowAsGm: Boolean(data.allowAsGm),
          isOnCall: Boolean(data.isOnCall),
          notes: data.notes ?? '',
        })
        .where(eq(units.id, data.id))
        .returning();
      return {
        ...updated[0],
        driverPhone: updated[0].driverPhone || '',
        status: updated[0].status as 'aktif' | 'maintenance',
      };
    }

    const inserted = await db
      .insert(units)
      .values({
        nopol: cleanNopol,
        driverName: data.driverName.trim(),
        driverPhone: (data.driverPhone || '').trim(),
        vendorId: data.vendorId,
        unitType: cleanType,
        status: data.status || 'aktif',
        minKoli: data.minKoli ?? null,
        allowAsGm: Boolean(data.allowAsGm),
        isOnCall: Boolean(data.isOnCall),
        notes: data.notes ?? '',
      })
      .returning();
    return {
      ...inserted[0],
      driverPhone: inserted[0].driverPhone || '',
      status: inserted[0].status as 'aktif' | 'maintenance',
    };
  } catch (error) {
    console.error('Database error in upsertUnit:', error);
    throw new Error('Gagal menyimpan unit armada. Pastikan nopol belum terdaftar.', {
      cause: error,
    });
  }
}

export async function deleteUnit(id: number): Promise<void> {
  try {
    const deleted = await db.delete(units).where(eq(units.id, id)).returning();
    if (!deleted[0]) {
      throw new Error('Unit armada tidak ditemukan.');
    }
  } catch (error) {
    console.error('Database error in deleteUnit:', error);
    throw new Error(
      error instanceof Error && error.message === 'Unit armada tidak ditemukan.'
        ? error.message
        : 'Gagal menghapus unit armada.',
      { cause: error }
    );
  }
}

export async function upsertCustomer(
  data: Omit<CustomerRule, 'id'> & { id?: number }
): Promise<CustomerRule> {
  try {
    const payload = {
      name: data.name.trim().toUpperCase(),
      defaultPickup: data.defaultPickup.trim(),
      routes: data.routes || [],
      allowedUnitTypes: data.allowedUnitTypes || [],
      forbiddenUnitTypes: data.forbiddenUnitTypes || [],
      priorityVendor: data.priorityVendor.trim(),
      defaultLoadingTime: data.defaultLoadingTime.trim(),
      notes: data.notes ?? '',
    };

    if (data.id) {
      const updated = await db
        .update(customers)
        .set(payload)
        .where(eq(customers.id, data.id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(customers)
      .values(payload)
      .onConflictDoUpdate({
        target: customers.name,
        set: payload,
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database error in upsertCustomer:', error);
    throw new Error('Gagal menyimpan aturan customer/project.', { cause: error });
  }
}

export async function deleteCustomer(id: number): Promise<void> {
  try {
    const deleted = await db.delete(customers).where(eq(customers.id, id)).returning();
    if (!deleted[0]) {
      throw new Error('Customer/project tidak ditemukan.');
    }
  } catch (error) {
    console.error('Database error in deleteCustomer:', error);
    throw new Error(
      error instanceof Error && error.message === 'Customer/project tidak ditemukan.'
        ? error.message
        : 'Gagal menghapus aturan customer/project.',
      { cause: error }
    );
  }
}

export async function saveImportTemplate(
  customerName: string,
  sheetName: string,
  columnMap: Record<string, string>
): Promise<ImportTemplate> {
  try {
    const cleanName = customerName.trim().toUpperCase() || 'DEFAULT';
    const inserted = await db
      .insert(importTemplates)
      .values({
        customerName: cleanName,
        sheetName: sheetName.trim() || 'Data Plan All',
        columnMap,
      })
      .onConflictDoUpdate({
        target: importTemplates.customerName,
        set: {
          sheetName: sheetName.trim() || 'Data Plan All',
          columnMap,
          updatedAt: new Date(),
        },
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database error in saveImportTemplate:', error);
    throw new Error('Gagal menyimpan template mapping Excel.', { cause: error });
  }
}

export interface BulkMasterTemplatePayload {
  unitTypes?: Array<{
    code: string;
    description?: string;
    defaultMinKoli?: number | null;
    aliases?: string[];
  }>;
  vendors?: Array<{
    name: string;
    type?: 'Kontrak' | 'On-call';
    isActive?: boolean;
    notes?: string;
    aliases?: string[];
  }>;
  units?: Array<{
    nopol: string;
    vendorName: string;
    unitType: string;
    driverName?: string;
    driverPhone?: string;
    minKoli?: number | null;
    allowAsGm?: boolean;
    isOnCall?: boolean;
    status?: 'aktif' | 'maintenance';
    notes?: string;
  }>;
  customers?: Array<{
    name: string;
    defaultPickup?: string;
    routes?: string[];
    allowedUnitTypes?: string[];
    forbiddenUnitTypes?: string[];
    priorityVendor?: string;
    defaultLoadingTime?: string;
    notes?: string;
  }>;
}

export async function importMasterDataFromTemplate(
  payload: BulkMasterTemplatePayload
): Promise<{
  unitTypesSaved: number;
  vendorsSaved: number;
  unitsSaved: number;
  customersSaved: number;
}> {
  try {
    return await db.transaction(async (tx) => {
      let unitTypesSaved = 0;
      let vendorsSaved = 0;
      let unitsSaved = 0;
      let customersSaved = 0;

      // 1. Upsert unitTypes + aliases
      for (const ut of payload.unitTypes ?? []) {
        const cleanCode = ut.code.trim().toUpperCase();
        if (!cleanCode) continue;
        await tx
          .insert(unitTypes)
          .values({
            code: cleanCode,
            description: (ut.description ?? '').trim(),
            defaultMinKoli: ut.defaultMinKoli ?? null,
          })
          .onConflictDoUpdate({
            target: unitTypes.code,
            set: {
              description: (ut.description ?? '').trim(),
              defaultMinKoli: ut.defaultMinKoli ?? null,
            },
          });
        unitTypesSaved++;

        for (const alias of ut.aliases ?? []) {
          const cleanAlias = alias.trim().toUpperCase();
          if (!cleanAlias) continue;
          await tx
            .insert(unitTypeAliases)
            .values({ alias: cleanAlias, unitTypeCode: cleanCode })
            .onConflictDoUpdate({
              target: unitTypeAliases.alias,
              set: { unitTypeCode: cleanCode },
            });
        }
      }

      // 2. Upsert vendors + aliases
      const existingVendors = await tx.select().from(vendors);
      const vendorByLowerName = new Map(
        existingVendors.map((v) => [v.name.trim().toLowerCase(), v])
      );

      for (const v of payload.vendors ?? []) {
        const cleanName = v.name.trim();
        if (!cleanName) continue;
        const typeVal = v.type === 'On-call' ? 'On-call' : 'Kontrak';
        const isActiveVal = v.isActive !== false;
        const notesVal = (v.notes ?? '').trim();

        const existing = vendorByLowerName.get(cleanName.toLowerCase());
        let savedVendorId: number;
        if (existing) {
          const updated = await tx
            .update(vendors)
            .set({
              type: typeVal,
              isActive: isActiveVal,
              notes: notesVal,
            })
            .where(eq(vendors.id, existing.id))
            .returning();
          savedVendorId = updated[0].id;
        } else {
          const inserted = await tx
            .insert(vendors)
            .values({
              name: cleanName,
              type: typeVal,
              isActive: isActiveVal,
              notes: notesVal,
            })
            .onConflictDoUpdate({
              target: vendors.name,
              set: {
                type: typeVal,
                isActive: isActiveVal,
                notes: notesVal,
              },
            })
            .returning();
          savedVendorId = inserted[0].id;
          vendorByLowerName.set(cleanName.toLowerCase(), inserted[0]);
        }
        vendorsSaved++;

        for (const alias of v.aliases ?? []) {
          const cleanAlias = alias.trim().toUpperCase();
          if (!cleanAlias) continue;
          await tx
            .insert(vendorAliases)
            .values({ alias: cleanAlias, vendorId: savedVendorId })
            .onConflictDoUpdate({
              target: vendorAliases.alias,
              set: { vendorId: savedVendorId },
            });
        }
      }

      // Refresh vendor aliases & unitType aliases for unit resolution
      const [allVendors, allVendorAliases, allTypeAliases] = await Promise.all([
        tx.select().from(vendors),
        tx.select().from(vendorAliases),
        tx.select().from(unitTypeAliases),
      ]);
      const finalVendorMap = new Map(
        allVendors.map((v) => [v.name.trim().toLowerCase(), v])
      );
      const aliasToVendorId = new Map(
        allVendorAliases.map((a) => [a.alias.trim().toUpperCase(), a.vendorId])
      );

      // 3. Upsert units by nopol
      for (const u of payload.units ?? []) {
        const cleanNopol = normalizeNopol(u.nopol);
        if (!cleanNopol) continue;

        const rawVendorKey = u.vendorName.trim();
        const resolvedVendorId =
          finalVendorMap.get(rawVendorKey.toLowerCase())?.id ??
          aliasToVendorId.get(rawVendorKey.toUpperCase());
        if (!resolvedVendorId) {
          throw new Error(
            `Vendor "${u.vendorName}" untuk unit ${cleanNopol} tidak ditemukan.`
          );
        }

        const cleanType = normalizeUnitType(u.unitType, allTypeAliases);
        const unitValues = {
          nopol: cleanNopol,
          driverName: (u.driverName ?? '').trim(),
          driverPhone: (u.driverPhone ?? '').trim(),
          vendorId: resolvedVendorId,
          unitType: cleanType,
          status: u.status === 'maintenance' ? 'maintenance' : 'aktif',
          minKoli: u.minKoli ?? null,
          allowAsGm: Boolean(u.allowAsGm),
          isOnCall: Boolean(u.isOnCall),
          notes: (u.notes ?? '').trim(),
        };

        await tx
          .insert(units)
          .values(unitValues)
          .onConflictDoUpdate({
            target: units.nopol,
            set: unitValues,
          });
        unitsSaved++;
      }

      // 4. Upsert customers by uppercase name
      for (const c of payload.customers ?? []) {
        const cleanName = c.name.trim().toUpperCase();
        if (!cleanName) continue;
        const custValues = {
          name: cleanName,
          defaultPickup: (c.defaultPickup ?? '').trim(),
          routes: c.routes ?? [],
          allowedUnitTypes: (c.allowedUnitTypes ?? []).map((x) =>
            normalizeUnitType(x, allTypeAliases)
          ),
          forbiddenUnitTypes: (c.forbiddenUnitTypes ?? []).map((x) =>
            normalizeUnitType(x, allTypeAliases)
          ),
          priorityVendor: (c.priorityVendor ?? '').trim(),
          defaultLoadingTime: (c.defaultLoadingTime ?? '').trim(),
          notes: (c.notes ?? '').trim(),
        };
        await tx
          .insert(customers)
          .values(custValues)
          .onConflictDoUpdate({
            target: customers.name,
            set: custValues,
          });
        customersSaved++;
      }

      return { unitTypesSaved, vendorsSaved, unitsSaved, customersSaved };
    });
  } catch (error) {
    console.error('Database error in importMasterDataFromTemplate:', error);
    throw new Error(
      error instanceof Error && error.message.includes('tidak ditemukan')
        ? error.message
        : 'Gagal mengimpor template master data.',
      { cause: error }
    );
  }
}

export async function getOrders(filters?: {
  planDate?: string;
  startDate?: string;
  endDate?: string;
}): Promise<FleetOrder[]> {
  try {
    let rows;
    if (filters?.planDate) {
      rows = await db
        .select()
        .from(orders)
        .where(eq(orders.planDate, filters.planDate))
        .orderBy(asc(orders.rit), asc(orders.id));
    } else if (filters?.startDate && filters?.endDate) {
      rows = await db
        .select()
        .from(orders)
        .where(
          and(
            gte(orders.planDate, filters.startDate),
            lte(orders.planDate, filters.endDate)
          )
        )
        .orderBy(desc(orders.planDate), asc(orders.rit), asc(orders.id));
    } else {
      rows = await db
        .select()
        .from(orders)
        .orderBy(desc(orders.planDate), asc(orders.rit), asc(orders.id));
    }
    return rows.map((r) => ({
      ...r,
      deliveryDate: r.deliveryDate || r.planDate,
      driverPhone: r.driverPhone || '',
      status: r.status as TripStatus,
    }));
  } catch (error) {
    console.error('Database error in getOrders:', error);
    throw new Error('Gagal memuat daftar order.', { cause: error });
  }
}

export async function getExistingDuplicateKeys(): Promise<string[]> {
  try {
    const rows = await db.select({ key: orders.duplicateKey }).from(orders);
    return rows.map((r) => r.key);
  } catch (error) {
    console.error('Database error in getExistingDuplicateKeys:', error);
    throw new Error('Gagal memeriksa duplikasi order.', { cause: error });
  }
}

export async function createSingleOrder(
  input: Partial<FleetOrder> & { planDate: string; project: string; destination: string },
  createdBy: string
): Promise<FleetOrder> {
  try {
    const cleanNopol = normalizeNopol(input.nopol);
    let allocatedUnitId: number | null = input.allocatedUnitId ?? null;
    let matchedUnitDriverPhone = '';
    if (cleanNopol) {
      const matched = await db.select().from(units).where(eq(units.nopol, cleanNopol));
      if (matched[0]) {
        if (!allocatedUnitId) allocatedUnitId = matched[0].id;
        matchedUnitDriverPhone = matched[0].driverPhone || '';
      }
    }

    const consoleGroup = input.consoleGroup || extractConsoleGroup(input.noted);
    const dupKey = buildDuplicateKey(
      input.planDate,
      input.project,
      input.pickup || '',
      input.destination,
      cleanNopol
    );
    const deliveryDate = (input.deliveryDate || input.planDate).trim();

    const inserted = await db
      .insert(orders)
      .values({
        planDate: input.planDate,
        deliveryDate,
        week: input.week || '',
        project: input.project.trim().toUpperCase(),
        pickup: (input.pickup || '').trim(),
        route: (input.route || '').trim(),
        destination: input.destination.trim(),
        colly: Math.max(0, Number(input.colly) || 0),
        qtyReq: Math.max(0, Number(input.qtyReq) || Number(input.colly) || 0),
        unitCharge: normalizeUnitType(input.unitCharge || ''),
        qtyAllocated: Math.max(0, Number(input.qtyAllocated) || 0),
        actualUnit: normalizeUnitType(input.actualUnit || ''),
        noted: (input.noted || '').trim(),
        remarks: (input.remarks || '').trim(),
        vendorName: (input.vendorName || '').trim(),
        driverName: (input.driverName || '').trim(),
        driverPhone: (input.driverPhone || matchedUnitDriverPhone || '').trim(),
        nopol: cleanNopol,
        status: input.status || 'Contract',
        rit: Math.max(1, Number(input.rit) || 1),
        pic: (input.pic || createdBy).trim(),
        atd: (input.atd || '').trim(),
        monthLabel: (input.monthLabel || '').trim(),
        consoleGroup,
        allocatedUnitId,
        minKoliOverrideReason: (input.minKoliOverrideReason || '').trim(),
        duplicateKey: dupKey,
        createdBy,
      })
      .returning();

    return {
      ...inserted[0],
      deliveryDate: inserted[0].deliveryDate || inserted[0].planDate,
      driverPhone: inserted[0].driverPhone || '',
      status: inserted[0].status as TripStatus,
    };
  } catch (error) {
    console.error('Database error in createSingleOrder:', error);
    throw new Error('Gagal membuat order pengiriman.', { cause: error });
  }
}

export async function bulkImportOrders(
  rows: Array<Partial<FleetOrder> & { planDate: string; project: string; destination: string }>,
  createdBy: string
): Promise<{ insertedCount: number; skippedDuplicates: number }> {
  try {
    const existingKeys = new Set(await getExistingDuplicateKeys());
    const allUnits = await db.select().from(units);
    const unitByNopol = new Map(allUnits.map((u) => [u.nopol, u]));

    const toInsert = [];
    let skippedDuplicates = 0;

    for (const r of rows) {
      const cleanNopol = normalizeNopol(r.nopol);
      const dupKey = buildDuplicateKey(
        r.planDate,
        r.project,
        r.pickup || '',
        r.destination,
        cleanNopol
      );
      if (existingKeys.has(dupKey)) {
        skippedDuplicates++;
        continue;
      }
      existingKeys.add(dupKey);
      const matchedUnit = cleanNopol ? unitByNopol.get(cleanNopol) : undefined;

      toInsert.push({
        planDate: r.planDate,
        deliveryDate: (r.deliveryDate || r.planDate).trim(),
        week: r.week || '',
        project: r.project.trim().toUpperCase(),
        pickup: (r.pickup || '').trim(),
        route: (r.route || '').trim(),
        destination: r.destination.trim(),
        colly: Math.max(0, Number(r.colly) || 0),
        qtyReq: Math.max(0, Number(r.qtyReq) || Number(r.colly) || 0),
        unitCharge: normalizeUnitType(r.unitCharge || ''),
        qtyAllocated: Math.max(0, Number(r.qtyAllocated) || 0),
        actualUnit: normalizeUnitType(r.actualUnit || ''),
        noted: (r.noted || '').trim(),
        remarks: (r.remarks || '').trim(),
        vendorName: (r.vendorName || '').trim(),
        driverName: (r.driverName || matchedUnit?.driverName || '').trim(),
        driverPhone: (r.driverPhone || matchedUnit?.driverPhone || '').trim(),
        nopol: cleanNopol,
        status: r.status || 'Contract',
        rit: Math.max(1, Number(r.rit) || 1),
        pic: (r.pic || createdBy).trim(),
        atd: (r.atd || '').trim(),
        monthLabel: (r.monthLabel || '').trim(),
        consoleGroup: r.consoleGroup || extractConsoleGroup(r.noted),
        allocatedUnitId: matchedUnit?.id ?? null,
        minKoliOverrideReason: '',
        duplicateKey: dupKey,
        createdBy,
      });
    }

    if (toInsert.length > 0) {
      await db.insert(orders).values(toInsert);
    }

    return { insertedCount: toInsert.length, skippedDuplicates };
  } catch (error) {
    console.error('Database error in bulkImportOrders:', error);
    throw new Error('Gagal mengimpor data order ke database.', { cause: error });
  }
}

export async function allocateOrder(params: {
  orderId: number;
  unitId: number;
  rit: number;
  deliveryDate?: string;
  actualUnit?: string;
  status?: TripStatus;
  consoleGroup?: string;
  remarks?: string;
  driverName?: string;
  driverPhone?: string;
  minKoliOverrideReason?: string;
}): Promise<FleetOrder> {
  try {
    const unitRows = await db.select().from(units).where(eq(units.id, params.unitId));
    const unit = unitRows[0];
    if (!unit) throw new Error('Unit armada tidak ditemukan.');

    const vendorRows = await db
      .select()
      .from(vendors)
      .where(eq(vendors.id, unit.vendorId));
    const vendor = vendorRows[0];

    const orderRows = await db
      .select()
      .from(orders)
      .where(eq(orders.id, params.orderId));
    const existingOrder = orderRows[0];
    if (!existingOrder) throw new Error('Order tidak ditemukan.');

    const actualUnit = normalizeUnitType(params.actualUnit || unit.unitType);
    const derivedStatus: TripStatus =
      params.status ||
      (unit.isOnCall || vendor?.type === 'On-call' ? 'On-call' : 'Contract');
    const cleanConsole = (params.consoleGroup ?? existingOrder.consoleGroup).trim();
    const dupKey = buildDuplicateKey(
      existingOrder.planDate,
      existingOrder.project,
      existingOrder.pickup,
      existingOrder.destination,
      unit.nopol
    );

    const resolvedDeliveryDate =
      params.deliveryDate !== undefined
        ? (params.deliveryDate.trim() || existingOrder.deliveryDate || existingOrder.planDate)
        : existingOrder.deliveryDate || existingOrder.planDate;

    const resolvedDriverPhone =
      params.driverPhone !== undefined
        ? params.driverPhone.trim()
        : unit.driverPhone || existingOrder.driverPhone || '';

    const updated = await db
      .update(orders)
      .set({
        allocatedUnitId: unit.id,
        nopol: unit.nopol,
        deliveryDate: resolvedDeliveryDate,
        driverName: (params.driverName ?? unit.driverName).trim(),
        driverPhone: resolvedDriverPhone,
        vendorName: vendor?.name || '',
        actualUnit,
        qtyAllocated: existingOrder.colly,
        status: derivedStatus,
        rit: Math.max(1, params.rit),
        consoleGroup: cleanConsole,
        remarks: params.remarks !== undefined ? params.remarks.trim() : existingOrder.remarks,
        minKoliOverrideReason:
          params.minKoliOverrideReason !== undefined
            ? params.minKoliOverrideReason.trim()
            : existingOrder.minKoliOverrideReason,
        duplicateKey: dupKey,
      })
      .where(eq(orders.id, params.orderId))
      .returning();

    // Sync override reason across console group if applicable
    if (params.minKoliOverrideReason && cleanConsole) {
      await db
        .update(orders)
        .set({ minKoliOverrideReason: params.minKoliOverrideReason.trim() })
        .where(
          and(
            eq(orders.planDate, existingOrder.planDate),
            eq(orders.allocatedUnitId, unit.id),
            eq(orders.rit, Math.max(1, params.rit))
          )
        );
    }

    return {
      ...updated[0],
      deliveryDate: updated[0].deliveryDate || updated[0].planDate,
      driverPhone: updated[0].driverPhone || '',
      status: updated[0].status as TripStatus,
    };
  } catch (error) {
    console.error('Database error in allocateOrder:', error);
    throw new Error('Gagal mengalokasikan order ke unit.', { cause: error });
  }
}

export async function unallocateOrder(orderId: number): Promise<FleetOrder> {
  try {
    const existing = await db.select().from(orders).where(eq(orders.id, orderId));
    if (!existing[0]) throw new Error('Order tidak ditemukan.');

    const dupKey = buildDuplicateKey(
      existing[0].planDate,
      existing[0].project,
      existing[0].pickup,
      existing[0].destination,
      ''
    );

    const updated = await db
      .update(orders)
      .set({
        allocatedUnitId: null,
        nopol: '',
        driverName: '',
        driverPhone: '',
        vendorName: '',
        actualUnit: '',
        qtyAllocated: 0,
        minKoliOverrideReason: '',
        duplicateKey: dupKey,
      })
      .where(eq(orders.id, orderId))
      .returning();

    return {
      ...updated[0],
      deliveryDate: updated[0].deliveryDate || updated[0].planDate,
      driverPhone: updated[0].driverPhone || '',
      status: updated[0].status as TripStatus,
    };
  } catch (error) {
    console.error('Database error in unallocateOrder:', error);
    throw new Error('Gagal membatalkan alokasi order.', { cause: error });
  }
}

export async function updateOrderFields(
  orderId: number,
  patch: Partial<FleetOrder>
): Promise<FleetOrder> {
  try {
    const existing = await db.select().from(orders).where(eq(orders.id, orderId));
    if (!existing[0]) throw new Error('Order tidak ditemukan.');
    const curr = existing[0];

    const updated = await db
      .update(orders)
      .set({
        deliveryDate:
          patch.deliveryDate !== undefined
            ? patch.deliveryDate.trim() || curr.planDate
            : curr.deliveryDate,
        colly: patch.colly !== undefined ? Math.max(0, Number(patch.colly)) : curr.colly,
        rit: patch.rit !== undefined ? Math.max(1, Number(patch.rit)) : curr.rit,
        remarks: patch.remarks !== undefined ? patch.remarks : curr.remarks,
        noted: patch.noted !== undefined ? patch.noted : curr.noted,
        driverName: patch.driverName !== undefined ? patch.driverName.trim() : curr.driverName,
        driverPhone: patch.driverPhone !== undefined ? patch.driverPhone.trim() : curr.driverPhone,
        consoleGroup:
          patch.consoleGroup !== undefined ? patch.consoleGroup : curr.consoleGroup,
        status: patch.status !== undefined ? patch.status : curr.status,
        atd: patch.atd !== undefined ? patch.atd : curr.atd,
        minKoliOverrideReason:
          patch.minKoliOverrideReason !== undefined
            ? patch.minKoliOverrideReason
            : curr.minKoliOverrideReason,
      })
      .where(eq(orders.id, orderId))
      .returning();

    return {
      ...updated[0],
      deliveryDate: updated[0].deliveryDate || updated[0].planDate,
      driverPhone: updated[0].driverPhone || '',
      status: updated[0].status as TripStatus,
    };
  } catch (error) {
    console.error('Database error in updateOrderFields:', error);
    throw new Error('Gagal memperbarui data order.', { cause: error });
  }
}

export async function deleteOrder(orderId: number): Promise<void> {
  try {
    await db.delete(orders).where(eq(orders.id, orderId));
  } catch (error) {
    console.error('Database error in deleteOrder:', error);
    throw new Error('Gagal menghapus order.', { cause: error });
  }
}

export async function copyPlanFromDate(
  sourceDate: string,
  targetDate: string,
  createdBy: string
): Promise<{ copiedCount: number }> {
  try {
    const sourceOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.planDate, sourceDate));

    if (sourceOrders.length === 0) {
      return { copiedCount: 0 };
    }

    const targetOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.planDate, targetDate));
    const existingKeys = new Set(targetOrders.map((o) => o.duplicateKey));

    const toInsert = [];
    for (const s of sourceOrders) {
      const dupKey = buildDuplicateKey(
        targetDate,
        s.project,
        s.pickup,
        s.destination,
        s.nopol
      );
      if (existingKeys.has(dupKey)) continue;
      existingKeys.add(dupKey);

      toInsert.push({
        planDate: targetDate,
        deliveryDate: computeCopiedDeliveryDate(s.planDate, s.deliveryDate, targetDate),
        week: s.week,
        project: s.project,
        pickup: s.pickup,
        route: s.route,
        destination: s.destination,
        colly: s.colly,
        qtyReq: s.qtyReq,
        unitCharge: s.unitCharge,
        qtyAllocated: s.qtyAllocated,
        actualUnit: s.actualUnit,
        noted: s.noted,
        remarks: s.remarks,
        vendorName: s.vendorName,
        driverName: s.driverName,
        driverPhone: s.driverPhone || '',
        nopol: s.nopol,
        status: s.status,
        rit: s.rit,
        pic: createdBy,
        atd: '',
        monthLabel: s.monthLabel,
        consoleGroup: s.consoleGroup,
        allocatedUnitId: s.allocatedUnitId,
        minKoliOverrideReason: s.minKoliOverrideReason,
        duplicateKey: dupKey,
        createdBy,
      });
    }

    if (toInsert.length > 0) {
      await db.insert(orders).values(toInsert);
    }

    return { copiedCount: toInsert.length };
  } catch (error) {
    console.error('Database error in copyPlanFromDate:', error);
    throw new Error('Gagal menyalin planning dari tanggal sebelumnya.', { cause: error });
  }
}

export async function createOrGetShareLink(
  planDate: string,
  createdBy: string
): Promise<{ token: string; planDate: string }> {
  try {
    const existing = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.planDate, planDate));
    if (existing[0]) {
      return { token: existing[0].token, planDate: existing[0].planDate };
    }

    const token = crypto.randomBytes(10).toString('hex');
    const inserted = await db
      .insert(shareLinks)
      .values({ token, planDate, createdBy })
      .returning();
    return { token: inserted[0].token, planDate: inserted[0].planDate };
  } catch (error) {
    console.error('Database error in createOrGetShareLink:', error);
    throw new Error('Gagal membuat tautan berbagi.', { cause: error });
  }
}

export async function getSharePlanByToken(token: string): Promise<{
  planDate: string;
  orders: FleetOrder[];
} | null> {
  try {
    const linkRows = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.token, token));
    if (!linkRows[0]) return null;

    const planOrders = await getOrders({ planDate: linkRows[0].planDate });
    return {
      planDate: linkRows[0].planDate,
      orders: planOrders.filter((o) => o.allocatedUnitId || o.nopol),
    };
  } catch (error) {
    console.error('Database error in getSharePlanByToken:', error);
    throw new Error('Gagal membuka tautan planning.', { cause: error });
  }
}

export interface DashboardSummary {
  totalDaysAvailable: number;
  availableMonths: string[];
  totalQtyAllocated: number;
  projectAllocation: ProjectAllocationSlice[];
  contractUnits: Array<{
    unitId: number;
    nopol: string;
    vendorName: string;
    unitType: string;
    status: string;
    daysUsed: number;
    daysAvailable: number;
    ritCount: number;
    totalKoli: number;
  }>;
  idleContractUnits: Array<{
    unitId: number;
    nopol: string;
    vendorName: string;
    unitType: string;
    status: string;
  }>;
  onCallByVendor: Array<{ vendorName: string; tripCount: number; totalKoli: number }>;
  onCallByProject: Array<{ project: string; tripCount: number; totalKoli: number }>;
  underMinimumTrips: Array<{
    planDate: string;
    nopol: string;
    unitType: string;
    vendorName: string;
    rit: number;
    totalKoli: number;
    minRequired: number;
    projects: string;
    reason: string;
  }>;
}

export async function getDashboardSummary(filters: {
  startDate?: string;
  endDate?: string;
  month?: string;
  project?: string;
  vendor?: string;
  unitType?: string;
  status?: string;
}): Promise<DashboardSummary> {
  try {
    const bundle = await getMasterDataBundle();
    const allOrders = await getOrders({
      startDate: filters.startDate,
      endDate: filters.endDate,
    });

    const getOrderMonth = (o: FleetOrder): string => {
      if (o.monthLabel?.trim()) return o.monthLabel.trim();
      const d = new Date(`${o.planDate}T00:00:00Z`);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleString('id-ID', { month: 'long', timeZone: 'UTC' });
      }
      return o.planDate.slice(0, 7);
    };

    const availableMonths = Array.from(new Set(allOrders.map(getOrderMonth))).filter(Boolean);

    const filteredOrders = allOrders.filter((o) => {
      if (filters.month && getOrderMonth(o) !== filters.month) return false;
      if (filters.project && o.project !== filters.project) return false;
      if (filters.vendor && o.vendorName !== filters.vendor) return false;
      if (
        filters.unitType &&
        normalizeUnitType(o.actualUnit || o.unitCharge) !== filters.unitType
      )
        return false;
      if (filters.status && o.status !== filters.status) return false;
      return true;
    });

    const { totalQtyAllocated, slices: projectAllocation } =
      aggregateProjectPieData(filteredOrders);

    const distinctDates = new Set(allOrders.map((o) => o.planDate));
    let totalDaysAvailable = Math.max(1, distinctDates.size);
    if (filters.startDate && filters.endDate) {
      const start = new Date(filters.startDate);
      const end = new Date(filters.endDate);
      const diff = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
      if (diff > 0) totalDaysAvailable = diff;
    }

    const contractMasterUnits = bundle.units.filter(
      (u) => !u.isOnCall && u.vendorType === 'Kontrak'
    );

    const contractUnits = contractMasterUnits.map((u) => {
      const unitOrders = filteredOrders.filter(
        (o) => o.allocatedUnitId === u.id || o.nopol === u.nopol
      );
      const daysUsed = new Set(unitOrders.map((o) => o.planDate)).size;
      const ritKeys = new Set(unitOrders.map((o) => `${o.planDate}|${o.rit}`));
      const totalKoli = unitOrders.reduce((s, o) => s + o.colly, 0);
      return {
        unitId: u.id,
        nopol: u.nopol,
        vendorName: u.vendorName || '-',
        unitType: u.unitType,
        status: u.status,
        daysUsed,
        daysAvailable: totalDaysAvailable,
        ritCount: ritKeys.size,
        totalKoli,
      };
    });

    const idleContractUnits = contractUnits
      .filter((u) => u.ritCount === 0)
      .map((u) => ({
        unitId: u.unitId,
        nopol: u.nopol,
        vendorName: u.vendorName,
        unitType: u.unitType,
        status: u.status,
      }));

    // Group allocated trips by date+nopol+rit for On-call & Under-Minimum analysis
    const tripMap = new Map<string, FleetOrder[]>();
    for (const o of filteredOrders) {
      if (!o.allocatedUnitId && !o.nopol) continue;
      const key = `${o.planDate}|${o.nopol || o.allocatedUnitId}|${o.rit}`;
      const list = tripMap.get(key) ?? [];
      list.push(o);
      tripMap.set(key, list);
    }

    const onCallVendorMap = new Map<string, { tripCount: number; totalKoli: number }>();
    const onCallProjectMap = new Map<string, { tripCount: number; totalKoli: number }>();
    const underMinimumTrips: DashboardSummary['underMinimumTrips'] = [];
    const unitByNopol = new Map(bundle.units.map((u) => [u.nopol, u]));

    for (const [, tripOrders] of tripMap) {
      const head = tripOrders[0];
      const totalKoli = tripOrders.reduce((s, o) => s + o.colly, 0);
      const unitMeta = head.nopol ? unitByNopol.get(head.nopol) : undefined;
      const effectiveType = normalizeUnitType(
        head.actualUnit || unitMeta?.unitType || head.unitCharge
      );

      if (head.status === 'On-call' || unitMeta?.isOnCall) {
        const venName = head.vendorName || 'Tanpa Vendor';
        const prevVen = onCallVendorMap.get(venName) ?? { tripCount: 0, totalKoli: 0 };
        onCallVendorMap.set(venName, {
          tripCount: prevVen.tripCount + 1,
          totalKoli: prevVen.totalKoli + totalKoli,
        });

        const projectsInTrip = Array.from(new Set(tripOrders.map((o) => o.project)));
        for (const proj of projectsInTrip) {
          const projKoli = tripOrders
            .filter((o) => o.project === proj)
            .reduce((s, o) => s + o.colly, 0);
          const prevProj = onCallProjectMap.get(proj) ?? { tripCount: 0, totalKoli: 0 };
          onCallProjectMap.set(proj, {
            tripCount: prevProj.tripCount + 1,
            totalKoli: prevProj.totalKoli + projKoli,
          });
        }
      }

      if (effectiveType === 'E-BV' || effectiveType === 'E-LT') {
        const minCheck = validateMinimumKoli(
          effectiveType,
          unitMeta?.minKoli ?? null,
          totalKoli
        );
        if (!minCheck.isValid && minCheck.minRequired) {
          const reason =
            tripOrders.find((o) => o.minKoliOverrideReason)?.minKoliOverrideReason ||
            'Tidak ada alasan tercatat';
          underMinimumTrips.push({
            planDate: head.planDate,
            nopol: head.nopol || '-',
            unitType: effectiveType,
            vendorName: head.vendorName || '-',
            rit: head.rit,
            totalKoli,
            minRequired: minCheck.minRequired,
            projects: Array.from(new Set(tripOrders.map((o) => o.project))).join(', '),
            reason,
          });
        }
      }
    }

    return {
      totalDaysAvailable,
      availableMonths,
      totalQtyAllocated,
      projectAllocation,
      contractUnits,
      idleContractUnits,
      onCallByVendor: Array.from(onCallVendorMap.entries()).map(([vendorName, v]) => ({
        vendorName,
        ...v,
      })),
      onCallByProject: Array.from(onCallProjectMap.entries()).map(([project, v]) => ({
        project,
        ...v,
      })),
      underMinimumTrips,
    };
  } catch (error) {
    console.error('Database error in getDashboardSummary:', error);
    throw new Error('Gagal menghitung laporan utilisasi armada.', { cause: error });
  }
}
