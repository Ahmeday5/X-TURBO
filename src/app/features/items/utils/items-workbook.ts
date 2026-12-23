import type { Workbook, Worksheet } from 'exceljs';
import { STOCK_LEVEL_LABEL, Item } from '../models/item.model';
import { ItemGroup } from '../models/item-group.model';

/**
 * Layout of the items Excel export — the ONE place to change sheet names,
 * headers and order. Built to be re-uploaded through the items import
 * (`POST items/import`), which requires a «المجموعات» sheet next to the items.
 *
 * NOTE: the exact names the import expects live in the backend's official
 * `products-template.xlsx`, which the dashboard doesn't have. These names are
 * a best guess; if the import rejects a sheet or column, fix it here only.
 */
export const ITEMS_SHEET_NAME = 'الأصناف';
export const GROUPS_SHEET_NAME = 'المجموعات';

type CellValue = string | number | boolean | Date | null;

interface ColumnDef<T> {
  header: string;
  width: number;
  value: (row: T, ctx: WorkbookContext) => CellValue;
  /** Excel number format. `@` = text (keeps leading zeros of codes / barcodes). */
  format?: string;
  /** Computed by the system — exported for reference, ignored on import. */
  readOnly?: boolean;
}

interface WorkbookContext {
  groupsById: ReadonlyMap<string, ItemGroup>;
}

const TEXT = '@';
const MONEY = '#,##0.00';
const QTY = '#,##0';

const yesNo = (v: boolean): string => (v ? 'نعم' : 'لا');
const parentOf = (groupId: string | null | undefined, ctx: WorkbookContext): string =>
  (groupId && ctx.groupsById.get(groupId)?.parentName) || '';

/** Every field of an item, editable ones first, then what the system computes. */
const ITEM_COLUMNS: readonly ColumnDef<Item>[] = [
  { header: 'كود السيستم', width: 14, format: TEXT, value: (i) => i.code },
  { header: 'اسم الصنف', width: 36, value: (i) => i.name },
  { header: 'المجموعة', width: 22, value: (i) => i.groupName },
  { header: 'المجموعة الرئيسية', width: 22, value: (i, ctx) => parentOf(i.groupId, ctx) },
  { header: 'الوحدة', width: 10, value: (i) => i.unit },
  { header: 'الباركود', width: 18, format: TEXT, value: (i) => i.barcode || '' },
  { header: 'SKU', width: 16, format: TEXT, value: (i) => i.sku || '' },
  { header: 'الماركة', width: 16, value: (i) => i.brand || '' },
  { header: 'سعر الشراء', width: 13, format: MONEY, value: (i) => i.purchasePrice },
  { header: 'سعر البيع', width: 13, format: MONEY, value: (i) => i.salePrice },
  { header: 'نسبة الخصم %', width: 12, format: QTY, value: (i) => i.discountPercent ?? 0 },
  { header: 'سعر الكاشير', width: 13, format: MONEY, value: (i) => i.posPrice },
  { header: 'حد الطلب', width: 10, format: QTY, value: (i) => i.minStock },
  { header: 'يناسب السيارات', width: 36, value: (i) => i.compatibleWith || '' },
  { header: 'الوصف', width: 40, value: (i) => i.description || '' },
  { header: 'نشط', width: 8, value: (i) => yesNo(i.isActive) },
  // ── computed by the system ──
  { header: 'الرصيد', width: 10, format: QTY, readOnly: true, value: (i) => i.stock },
  { header: 'المحجوز', width: 10, format: QTY, readOnly: true, value: (i) => i.reserved },
  { header: 'المتاح', width: 10, format: QTY, readOnly: true, value: (i) => i.available },
  { header: 'حالة المخزون', width: 12, readOnly: true, value: (i) => STOCK_LEVEL_LABEL[i.level] ?? '' },
  { header: 'سعر البيع الفعلي للكاشير', width: 16, format: MONEY, readOnly: true, value: (i) => i.effectivePosPrice },
  { header: 'متوسط التقييم', width: 12, readOnly: true, value: (i) => i.averageRating || 0 },
  { header: 'عدد التقييمات', width: 12, format: QTY, readOnly: true, value: (i) => i.reviewsCount || 0 },
  { header: 'رابط الصورة', width: 40, readOnly: true, value: (i) => i.imageUrl || '' },
  { header: 'تاريخ الإضافة', width: 14, readOnly: true, format: 'yyyy-mm-dd', value: (i) => toDate(i.createdAt) },
];

const GROUP_COLUMNS: readonly ColumnDef<ItemGroup>[] = [
  { header: 'كود المجموعة', width: 14, format: TEXT, value: (g) => g.code },
  { header: 'اسم المجموعة', width: 26, value: (g) => g.name },
  { header: 'المجموعة الرئيسية', width: 26, value: (g) => g.parentName || '' },
  { header: 'الوصف', width: 40, value: (g) => g.description || '' },
  { header: 'اللون', width: 10, format: TEXT, value: (g) => g.color || '' },
  { header: 'نشطة', width: 8, value: (g) => yesNo(g.isActive) },
  { header: 'عدد الأصناف', width: 12, format: QTY, readOnly: true, value: (g) => g.itemsCount },
];

/** Builds the workbook (sheets: items, groups) into an `.xlsx` blob. ExcelJS loads only when called. */
export async function buildItemsWorkbook(items: readonly Item[], groups: readonly ItemGroup[]): Promise<Blob> {
  const excel = await loadExcelJs();
  const workbook: Workbook = new excel.Workbook();
  workbook.creator = 'X-TURBO';
  workbook.created = new Date();

  const ctx: WorkbookContext = { groupsById: new Map(groups.map((g) => [g.id, g])) };
  fillSheet(workbook.addWorksheet(ITEMS_SHEET_NAME), ITEM_COLUMNS, items, ctx);
  fillSheet(workbook.addWorksheet(GROUPS_SHEET_NAME), GROUP_COLUMNS, groups, ctx);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function fillSheet<T>(sheet: Worksheet, columns: readonly ColumnDef<T>[], rows: readonly T[], ctx: WorkbookContext): void {
  sheet.views = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }];
  sheet.columns = columns.map((c) => ({ header: c.header, width: c.width, style: c.format ? { numFmt: c.format } : {} }));

  for (const row of rows) sheet.addRow(columns.map((c) => c.value(row, ctx)));

  const header = sheet.getRow(1);
  header.height = 22;
  columns.forEach((c, index) => {
    const cell = header.getCell(index + 1);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    // Dark = editable; grey = computed by the system (reference only).
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: c.readOnly ? 'FF8C8C8C' : 'FF1F2937' } };
    if (c.readOnly) cell.note = 'للعرض فقط — يحسبه النظام ولا يُقرأ عند الاستيراد';
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}

function toDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** ExcelJS is CommonJS: depending on the bundler the namespace may sit under `default`. */
async function loadExcelJs(): Promise<typeof import('exceljs')> {
  const mod = (await import('exceljs')) as typeof import('exceljs') & { default?: typeof import('exceljs') };
  return mod.Workbook ? mod : mod.default!;
}
