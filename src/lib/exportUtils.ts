import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { buildWhatsAppUrl, getTodayLocalIsoDate } from './fleetRules';
import { buildMasterTemplateSheets } from './masterTemplate';
import type { FleetOrder, MasterDataBundle } from '../types/fleet';

function sortOrdersForExport(orders: FleetOrder[]): FleetOrder[] {
  return [...orders].sort((a, b) => {
    if (a.rit !== b.rit) return a.rit - b.rit;
    const aHasUnit = Boolean(a.nopol || a.allocatedUnitId);
    const bHasUnit = Boolean(b.nopol || b.allocatedUnitId);
    if (aHasUnit !== bHasUnit) return aHasUnit ? -1 : 1;
    return (a.nopol || '').localeCompare(b.nopol || '');
  });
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
