import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildPeriodBreakdown,
  formatUtilizationPercent,
  getOrderMonthLabel,
  type DashboardExportFilters,
  type PeriodBreakdownGranularity,
} from './dashboardPeriod';
import { buildWhatsAppUrl, getTodayLocalIsoDate } from './fleetRules';
import { buildMasterTemplateSheets } from './masterTemplate';
import type { DashboardSummary } from '../db/repository';
import type { FleetOrder, MasterDataBundle } from '../types/fleet';

function sortOrdersForExport(orders: FleetOrder[]): FleetOrder[] {
  return [...orders].sort((a, b) => {
    if (a.planDate !== b.planDate) return a.planDate.localeCompare(b.planDate);
    if (a.rit !== b.rit) return a.rit - b.rit;
    const aHasUnit = Boolean(a.nopol || a.allocatedUnitId);
    const bHasUnit = Boolean(b.nopol || b.allocatedUnitId);
    if (aHasUnit !== bHasUnit) return aHasUnit ? -1 : 1;
    return (a.nopol || '').localeCompare(b.nopol || '');
  });
}

function stampPdfPageNumbers(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    const height = doc.internal.pageSize.getHeight();
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`Halaman ${i} / ${pageCount}`, 14, height - 6);
  }
}

export function exportPlanningToExcel(planDate: string, orders: FleetOrder[]): void {
  const sorted = sortOrdersForExport(orders);
  const rows = sorted.map((o) => ({
    'Tanggal Plan': o.planDate,
    'Tanggal Kirim': o.deliveryDate || o.planDate,
    Rit: o.rit,
    'Jam Muat': o.remarks || '-',
    Unit: o.actualUnit || o.unitCharge || '-',
    Nopol: o.nopol || 'BELUM ALOKASI',
    Driver: o.driverName || '-',
    'No. HP Driver': o.driverPhone || '-',
    'Link WA Driver': buildWhatsAppUrl(o.driverPhone) || '-',
    Vendor: o.vendorName || '-',
    Project: o.project,
    Pickup: o.pickup || '-',
    Tujuan: o.destination,
    Koli: o.colly,
    Status: o.status,
    Catatan: Array.from(
      new Set(
        [
          o.consoleGroup,
          o.noted,
          o.minKoliOverrideReason ? `Min Koli: ${o.minKoliOverrideReason}` : '',
        ]
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).join(' | '),
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Fleet Plan');
  XLSX.writeFile(wb, `Fleet-Planning-${planDate}.xlsx`);
}

export function exportPlanningToPdf(planDate: string, orders: FleetOrder[]): void {
  const sorted = sortOrdersForExport(orders);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFontSize(14);
  doc.text(`Fleet Planning Harian — ${planDate}`, 14, 15);
  doc.setFontSize(9);
  const allocatedCount = sorted.filter((o) => o.allocatedUnitId || o.nopol).length;
  const totalKoli = sorted.reduce((s, o) => s + o.colly, 0);
  doc.text(
    `Total Order: ${sorted.length}  |  Teralokasi: ${allocatedCount}  |  Total Koli: ${totalKoli}`,
    14,
    21
  );

  autoTable(doc, {
    startY: 26,
    styles: { fontSize: 7, cellPadding: 1.8 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [
      [
        'Tgl Plan',
        'Tgl Kirim',
        'Rit',
        'Jam Muat',
        'Unit',
        'Nopol',
        'Driver',
        'No. HP Driver',
        'Vendor',
        'Project',
        'Pickup',
        'Tujuan',
        'Koli',
        'Status',
        'Catatan',
      ],
    ],
    body: sorted.map((o) => [
      o.planDate,
      o.deliveryDate || o.planDate,
      String(o.rit),
      o.remarks || '-',
      o.actualUnit || o.unitCharge || '-',
      o.nopol || 'BELUM ALOKASI',
      o.driverName || '-',
      o.driverPhone || '-',
      o.vendorName || '-',
      o.project,
      o.pickup || '-',
      o.destination,
      String(o.colly),
      o.status,
      Array.from(
        new Set(
          [
            o.consoleGroup,
            o.noted,
            o.minKoliOverrideReason
              ? `Alasan Min: ${o.minKoliOverrideReason}`
              : '',
          ]
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).join(' | ') || '-',
    ]),
  });

  stampPdfPageNumbers(doc);
  doc.save(`Fleet-Planning-${planDate}.pdf`);
}

export function downloadSampleExcelTemplate(planDate: string): void {
  const sampleRows = [
    {
      DATE: planDate,
      'DELIVERY DATE': planDate,
      WEEK: 'W47',
      PROJECT: 'NIKE',
      PICKUP: 'F14',
      ROUTE: 'JKT-BDG',
      DESTINATION: 'Paris Van Java Bandung',
      COLLY: 36,
      'QTY REQ': 36,
      'UNIT CHARGE': 'eLT',
      'QTY ALLOCATED': 0,
      'ACTUAL UNIT': '',
      NOTED: 'CONSOLE 3',
      REMARKS: 'Jam 08:00',
      Allocation: 'AB CARGO',
      DRIVER: '',
      'NO HP DRIVER': '081234567890',
      NOPOL: '',
      STATUS: 'CONTRACT RIT 2',
      PIC: 'Planner',
      ATD: '',
      Month: 'November',
    },
    {
      DATE: planDate,
      'DELIVERY DATE': planDate,
      WEEK: 'W47',
      PROJECT: 'MAA',
      PICKUP: 'CELLA',
      ROUTE: 'JKT-TNG',
      DESTINATION: 'AEON Mall BSD',
      COLLY: 22,
      'QTY REQ': 22,
      'UNIT CHARGE': 'eBV',
      'QTY ALLOCATED': 0,
      'ACTUAL UNIT': '',
      NOTED: 'Pengiriman pagi',
      REMARKS: 'Jam 09:00',
      Allocation: 'Aulia',
      DRIVER: '',
      'NO HP DRIVER': '',
      NOPOL: '',
      STATUS: 'Contract',
      PIC: 'Planner',
      ATD: '',
      Month: 'November',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Data Plan All');
  XLSX.writeFile(wb, `Template-Data-Plan-All-${planDate}.xlsx`);
}

export function downloadMasterDataTemplate(
  mode: 'blank' | 'current',
  master?: MasterDataBundle
): void {
  const sheets = buildMasterTemplateSheets(mode, master);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheets.unitTypes), 'Tipe Unit');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheets.vendors), 'Vendor');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheets.units), 'Unit Armada');
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(sheets.customers),
    'Aturan Customer'
  );
  const fileName =
    mode === 'current'
      ? `Master-Data-Armada-${getTodayLocalIsoDate()}.xlsx`
      : 'Template-Master-Data-Armada.xlsx';
  XLSX.writeFile(wb, fileName);
}

export interface DashboardExportParams {
  summary: DashboardSummary;
  orders: FleetOrder[];
  startDate: string;
  endDate: string;
  periodLabel: string;
  fileSuffix: string;
  breakdownGranularity: PeriodBreakdownGranularity;
  breakdownTitle: string;
  filters: DashboardExportFilters;
}

function buildFilterDescription(filters: DashboardExportFilters): string {
  const parts: string[] = [];
  if (filters.month) parts.push(`Month: ${filters.month}`);
  if (filters.project) parts.push(`Project: ${filters.project}`);
  if (filters.vendor) parts.push(`Vendor: ${filters.vendor}`);
  if (filters.unitType) parts.push(`Tipe: ${filters.unitType}`);
  if (filters.status) parts.push(`Status: ${filters.status}`);
  return parts.length > 0 ? parts.join(' | ') : 'Semua Data (Tanpa Filter Tambahan)';
}

function buildOrderNoteString(o: FleetOrder): string {
  return Array.from(
    new Set(
      [
        o.consoleGroup,
        o.noted,
        o.minKoliOverrideReason ? `Min Koli: ${o.minKoliOverrideReason}` : '',
      ]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).join(' | ');
}

export function exportDashboardToExcel(params: DashboardExportParams): void {
  const {
    summary,
    orders,
    startDate,
    endDate,
    periodLabel,
    fileSuffix,
    breakdownGranularity,
    filters,
  } = params;

  const totalContractRits = summary.contractUnits.reduce((s, u) => s + u.ritCount, 0);
  const totalOnCallTrips = summary.onCallByVendor.reduce((s, v) => s + v.tripCount, 0);
  const breakdownRows = buildPeriodBreakdown(orders, breakdownGranularity);
  const filterDesc = buildFilterDescription(filters);

  const wb = XLSX.utils.book_new();

  // 1. Ringkasan Sheet
  const summaryAoa: (string | number)[][] = [
    ['LAPORAN DASHBOARD UTILISASI & AUDIT MUATAN'],
    ['Periode', periodLabel],
    ['Rentang Tanggal', `${startDate || '-'} s/d ${endDate || '-'}`],
    ['Filter Aktif', filterDesc],
    ['Tanggal Export', getTodayLocalIsoDate()],
    [],
    ['RINGKASAN KPI', 'NILAI'],
    ['Total Rit Unit Kontrak', totalContractRits],
    ['Periode Hari Tersedia', summary.totalDaysAvailable],
    ['Total Unit Kontrak', summary.contractUnits.length],
    ['Unit Kontrak Menganggur', summary.idleContractUnits.length],
    ['Total Trip On-Call', totalOnCallTrips],
    ['Total Koli Teralokasi', summary.totalQtyAllocated],
    ['Trip Di Bawah Minimum Koli', summary.underMinimumTrips.length],
    ['Total Order Terfilter', orders.length],
    [],
    ['ALOKASI PER PROJECT', 'TOTAL KOLI ALOKASI', 'PERSENTASE (%)', 'JUMLAH TRIP'],
    ...(summary.projectAllocation.length > 0
      ? summary.projectAllocation.map((p) => [
          p.project,
          p.qtyAllocated,
          Number(p.percentage.toFixed(1)),
          p.tripCount,
        ])
      : [['Tidak ada data alokasi project pada periode ini', 0, 0, 0]]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryAoa), 'Ringkasan');

  // 2. Rekap Periodik Sheet
  const breakdownAoa: (string | number)[][] = [
    [
      'Periode',
      'Total Order',
      'Order Teralokasi',
      'Belum Alokasi',
      'Total Rit (Trip)',
      'Trip Kontrak',
      'Trip On-Call',
      'Total Koli',
    ],
    ...(breakdownRows.length > 0
      ? breakdownRows.map((r) => [
          r.periodLabel,
          r.orderCount,
          r.allocatedCount,
          r.unallocatedCount,
          r.ritCount,
          r.contractTripCount,
          r.onCallTripCount,
          r.totalKoli,
        ])
      : [['Tidak ada order pada periode ini', 0, 0, 0, 0, 0, 0, 0]]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(breakdownAoa), 'Rekap Periodik');

  // 3. Utilisasi Kontrak Sheet
  const contractAoa: (string | number)[][] = [
    [
      'Nopol',
      'Vendor',
      'Tipe Unit',
      'Status Unit',
      'Hari Pakai',
      'Hari Tersedia',
      'Utilisasi (%)',
      'Jumlah Rit',
      'Total Koli',
    ],
    ...(summary.contractUnits.length > 0
      ? summary.contractUnits.map((u) => [
          u.nopol,
          u.vendorName,
          u.unitType,
          u.status,
          u.daysUsed,
          u.daysAvailable,
          formatUtilizationPercent(u.daysUsed, u.daysAvailable),
          u.ritCount,
          u.totalKoli,
        ])
      : [['Tidak ada unit kontrak', '-', '-', '-', 0, 0, '0.0%', 0, 0]]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(contractAoa), 'Utilisasi Kontrak');

  // 4. Unit Menganggur Sheet
  const idleAoa: (string | number)[][] = [
    ['Nopol', 'Vendor', 'Tipe Unit', 'Status Unit'],
    ...(summary.idleContractUnits.length > 0
      ? summary.idleContractUnits.map((u) => [u.nopol, u.vendorName, u.unitType, u.status])
      : [['Semua unit kontrak terpakai', '-', '-', '-']]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(idleAoa), 'Unit Menganggur');

  // 5. On-Call Summary Sheet
  const onCallAoa: (string | number)[][] = [
    ['ON-CALL PER VENDOR', 'JUMLAH TRIP', 'TOTAL KOLI'],
    ...(summary.onCallByVendor.length > 0
      ? summary.onCallByVendor.map((v) => [v.vendorName, v.tripCount, v.totalKoli])
      : [['Belum ada trip on-call per vendor', 0, 0]]),
    [],
    ['ON-CALL PER PROJECT', 'JUMLAH TRIP', 'TOTAL KOLI'],
    ...(summary.onCallByProject.length > 0
      ? summary.onCallByProject.map((p) => [p.project, p.tripCount, p.totalKoli])
      : [['Belum ada trip on-call per project', 0, 0]]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(onCallAoa), 'On-Call Summary');

  // 6. Audit Min Koli Sheet
  const auditAoa: (string | number)[][] = [
    [
      'Tanggal Plan',
      'Nopol',
      'Rit',
      'Tipe Unit',
      'Vendor',
      'Project',
      'Total Koli',
      'Min Wajib',
      'Alasan Planner',
    ],
    ...(summary.underMinimumTrips.length > 0
      ? summary.underMinimumTrips.map((item) => [
          item.planDate,
          item.nopol,
          item.rit,
          item.unitType,
          item.vendorName,
          item.projects,
          item.totalKoli,
          item.minRequired,
          item.reason,
        ])
      : [['Tidak ada pelanggaran minimum koli', '-', 0, '-', '-', '-', 0, 0, '-']]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(auditAoa), 'Audit Min Koli');

  // 7. Detail Order Sheet
  const sortedOrders = sortOrdersForExport(orders);
  const detailAoa: (string | number)[][] = [
    [
      'Tanggal Plan',
      'Tanggal Kirim',
      'Bulan',
      'Week',
      'Project',
      'Pickup',
      'Tujuan',
      'Koli',
      'Unit Charge',
      'Actual Unit',
      'Nopol',
      'Driver',
      'No. HP Driver',
      'Link WA Driver',
      'Vendor',
      'Status',
      'Rit',
      'Jam Muat',
      'Catatan',
    ],
    ...(sortedOrders.length > 0
      ? sortedOrders.map((o) => [
          o.planDate,
          o.deliveryDate || o.planDate,
          getOrderMonthLabel(o),
          o.week || '-',
          o.project,
          o.pickup || '-',
          o.destination,
          o.colly,
          o.unitCharge || '-',
          o.actualUnit || o.unitCharge || '-',
          o.nopol || 'BELUM ALOKASI',
          o.driverName || '-',
          o.driverPhone || '-',
          buildWhatsAppUrl(o.driverPhone) || '-',
          o.vendorName || '-',
          o.status,
          o.rit,
          o.remarks || '-',
          buildOrderNoteString(o) || '-',
        ])
      : [['Tidak ada data order pada filter ini', '-', '-', '-', '-', '-', '-', 0, '-', '-', '-', '-', '-', '-', '-', '-', 0, '-', '-']]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detailAoa), 'Detail Order');

  XLSX.writeFile(wb, `Dashboard-Utilisasi-${fileSuffix}.xlsx`);
}

export function exportDashboardToPdf(params: DashboardExportParams): void {
  const {
    summary,
    orders,
    startDate,
    endDate,
    periodLabel,
    fileSuffix,
    breakdownGranularity,
    breakdownTitle,
    filters,
  } = params;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const getNextY = (fallback: number): number => {
    const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    return (last?.finalY ?? fallback) + 8;
  };

  const totalContractRits = summary.contractUnits.reduce((s, u) => s + u.ritCount, 0);
  const totalOnCallTrips = summary.onCallByVendor.reduce((s, v) => s + v.tripCount, 0);
  const breakdownRows = buildPeriodBreakdown(orders, breakdownGranularity);
  const filterDesc = buildFilterDescription(filters);

  doc.setFontSize(14);
  doc.text(`Dashboard Utilisasi & Audit Muatan — ${periodLabel}`, 14, 15);
  doc.setFontSize(8.5);
  doc.text(
    `Rentang: ${startDate || '-'} s/d ${endDate || '-'}   |   Filter: ${filterDesc}   |   Dicetak: ${getTodayLocalIsoDate()}`,
    14,
    21
  );

  // KPI Table
  autoTable(doc, {
    startY: 25,
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [
      [
        'Total Rit Kontrak',
        'Hari Tersedia',
        'Unit Kontrak',
        'Unit Menganggur',
        'Trip On-Call',
        'Total Koli Alokasi',
        'Audit Min Koli',
        'Total Order',
      ],
    ],
    body: [
      [
        String(totalContractRits),
        String(summary.totalDaysAvailable),
        String(summary.contractUnits.length),
        String(summary.idleContractUnits.length),
        String(totalOnCallTrips),
        String(summary.totalQtyAllocated),
        String(summary.underMinimumTrips.length),
        String(orders.length),
      ],
    ],
  });

  // Period Breakdown Table
  let currentY = getNextY(45);
  doc.setFontSize(10);
  doc.text(breakdownTitle, 14, currentY);
  autoTable(doc, {
    startY: currentY + 2,
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [30, 58, 138] },
    head: [
      [
        'Periode',
        'Total Order',
        'Teralokasi',
        'Belum Alokasi',
        'Total Rit',
        'Trip Kontrak',
        'Trip On-Call',
        'Total Koli',
      ],
    ],
    body:
      breakdownRows.length > 0
        ? breakdownRows.map((r) => [
            r.periodLabel,
            String(r.orderCount),
            String(r.allocatedCount),
            String(r.unallocatedCount),
            String(r.ritCount),
            String(r.contractTripCount),
            String(r.onCallTripCount),
            String(r.totalKoli),
          ])
        : [['Tidak ada order pada periode ini', '0', '0', '0', '0', '0', '0', '0']],
  });

  // Project Allocation Table (if any)
  if (summary.projectAllocation.length > 0) {
    currentY = getNextY(currentY + 20);
    doc.setFontSize(10);
    doc.text('Alokasi Muatan per Project', 14, currentY);
    autoTable(doc, {
      startY: currentY + 2,
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [15, 23, 42] },
      head: [['Project', 'Total Koli Alokasi', 'Persentase (%)', 'Jumlah Trip']],
      body: summary.projectAllocation.map((p) => [
        p.project,
        String(p.qtyAllocated),
        `${p.percentage.toFixed(1)}%`,
        String(p.tripCount),
      ]),
    });
  }

  // Contract Unit Utilization Table
  currentY = getNextY(currentY + 20);
  doc.setFontSize(10);
  doc.text('Utilisasi Unit Kontrak', 14, currentY);
  autoTable(doc, {
    startY: currentY + 2,
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [15, 23, 42] },
    head: [
      ['Nopol', 'Vendor', 'Tipe', 'Status', 'Hari Pakai', 'Tersedia', 'Utilisasi', 'Rit', 'Koli'],
    ],
    body:
      summary.contractUnits.length > 0
        ? summary.contractUnits.map((u) => [
            u.nopol,
            u.vendorName,
            u.unitType,
            u.status,
            String(u.daysUsed),
            String(u.daysAvailable),
            formatUtilizationPercent(u.daysUsed, u.daysAvailable),
            String(u.ritCount),
            String(u.totalKoli),
          ])
        : [['Tidak ada unit kontrak', '-', '-', '-', '0', '0', '0.0%', '0', '0']],
  });

  // Idle Contract Units (if any)
  if (summary.idleContractUnits.length > 0) {
    currentY = getNextY(currentY + 20);
    doc.setFontSize(10);
    doc.text(`Unit Kontrak Menganggur (${summary.idleContractUnits.length})`, 14, currentY);
    autoTable(doc, {
      startY: currentY + 2,
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [180, 83, 9] },
      head: [['Nopol', 'Vendor', 'Tipe Unit', 'Status Unit']],
      body: summary.idleContractUnits.map((u) => [
        u.nopol,
        u.vendorName,
        u.unitType,
        u.status,
      ]),
    });
  }

  // On-Call Summary
  if (summary.onCallByVendor.length > 0 || summary.onCallByProject.length > 0) {
    currentY = getNextY(currentY + 20);
    doc.setFontSize(10);
    doc.text('Frekuensi Trip On-Call (Per Vendor & Project)', 14, currentY);
    autoTable(doc, {
      startY: currentY + 2,
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [15, 23, 42] },
      head: [['Kategori', 'Nama', 'Jumlah Trip', 'Total Koli']],
      body: [
        ...summary.onCallByVendor.map((v) => [
          'Vendor',
          v.vendorName,
          String(v.tripCount),
          String(v.totalKoli),
        ]),
        ...summary.onCallByProject.map((p) => [
          'Project',
          p.project,
          String(p.tripCount),
          String(p.totalKoli),
        ]),
      ],
    });
  }

  // Audit Minimum Koli
  currentY = getNextY(currentY + 20);
  doc.setFontSize(10);
  doc.text('Audit Minimum Koli (E-BV < 30 / E-LT < 50)', 14, currentY);
  autoTable(doc, {
    startY: currentY + 2,
    styles: { fontSize: 7.5, cellPadding: 1.8 },
    headStyles: { fillColor: [185, 28, 28] },
    head: [['Tanggal', 'Nopol (Rit)', 'Tipe', 'Vendor', 'Project', 'Koli / Min', 'Alasan Planner']],
    body:
      summary.underMinimumTrips.length > 0
        ? summary.underMinimumTrips.map((item) => [
            item.planDate,
            `${item.nopol} (Rit ${item.rit})`,
            item.unitType,
            item.vendorName,
            item.projects,
            `${item.totalKoli} / ${item.minRequired}`,
            item.reason,
          ])
        : [['Tidak ada pelanggaran minimum koli pada periode ini', '-', '-', '-', '-', '-', '-']],
  });

  stampPdfPageNumbers(doc);
  doc.save(`Dashboard-Utilisasi-${fileSuffix}.pdf`);
}

