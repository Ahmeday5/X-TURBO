import { StatusView } from '../../../shared/models/status-tone.model';
import { IconName } from '../../../shared/components/icon/icon.component';

/**
 * Wire contract of the documents API — every stock / trade document shares
 * one shape (header + item lines + totals) and differs only by `kind`.
 * What each kind needs (party, warehouses, prices, payment, stock effect)
 * is described once in DOC_KIND_CONFIG and drives both UI and validation.
 */

export type DocKind =
  | 'quotation'
  | 'sale'
  | 'purchase'
  | 'sale-return'
  | 'purchase-return'
  | 'transfer'
  | 'reservation';

/**
 * draft          → editable, no effect.
 * pending-review → (review-flow kinds only — purchase invoices) saved by the
 *                  author, waiting for the warehouse manager to activate
 *                  (`post`) or `cancel` it. Editable / deletable like a draft,
 *                  no effect on stock or the ledger yet.
 * posted         → effects applied (stock / balances). For a voucher transfer: issued, in transit.
 *                  For a reservation: items held. For a quotation: approved / sent.
 * completed      → follow-up done: voucher transfer received, reservation delivered,
 *                  quotation converted to a sale.
 * cancelled      → effects reversed.
 */
export type DocStatus = 'draft' | 'pending-review' | 'posted' | 'completed' | 'cancelled';

/** Not yet effective — the author can still edit / delete it, and it can be posted. */
export function isOpenStatus(status: DocStatus): boolean {
  return status === 'draft' || status === 'pending-review';
}

export type DocPaymentMethod = 'cash' | 'card' | 'wallet' | 'bank' | 'credit';

export interface DocLine {
  /** 1-based line number within the document — the key for the receive action. */
  lineNo: number;
  itemId: string;
  code: string;
  name: string;
  unit: string;
  qty: number;
  /** Unit price (sale or purchase price depending on kind; cost for stock moves). */
  price: number;
  /** 0–100, per line. */
  discountPct: number;
  /** qty × price × (1 − discountPct/100), rounded to 2dp. */
  total: number;
  /** Reason for the line (purchase-return receiving) — free text, else `null`. */
  reason: string | null;
  /**
   * The item's CURRENT primary photo (public URL, no token) — `null` = none.
   * Not a snapshot: an old document shows the item's latest photo.
   */
  imageUrl: string | null;
}

interface DocumentHeader {
  id: string;
  kind: DocKind;
  /** e.g. `SI-000123`. */
  number: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Arrival date recorded on the warehouse receiving step — `null` before receipt. */
  receivedDate: string | null;
  /** Reservation pickup / quotation validity / credit due date. */
  dueDate: string | null;
  partyId: string | null;
  partyName: string | null;
  warehouseId: string;
  warehouseName: string;
  /** Destination for transfers. */
  toWarehouseId: string | null;
  toWarehouseName: string | null;
  /** Supplier invoice no., PO, reason… free text. */
  reference: string;
  /** Part of the API contract; not used by any kind this dashboard manages (always null). */
  reason: string | null;
  paymentMethod: DocPaymentMethod | null;
  subtotal: number;
  /** Header discount (amount). */
  discount: number;
  /** VAT %. */
  taxPct: number;
  tax: number;
  total: number;
  paid: number;
  remaining: number;
  status: DocStatus;
  channel: 'erp' | 'pos';
  /** The document this one was created from (quotation → sale, reservation → sale, sale → return). */
  sourceId: string | null;
  sourceNumber: string | null;
  /** Documents created from this one. */
  targetId: string | null;
  targetNumber: string | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  postedAt: string | null;
}

/** List row. */
export interface DocumentSummary extends DocumentHeader {
  linesCount: number;
  totalQty: number;
}

/** Full document (`GET documents/:id`). */
export interface Document extends DocumentHeader {
  lines: DocLine[];
}

/** `createdBy` of the sales invoices the server issues when an order is delivered. */
export const ORDER_INVOICE_CREATOR = 'النظام — تسليم طلب';

/**
 * The order a sales invoice was issued for, or `null`. Server-issued order
 * invoices carry the order number in both `sourceNumber` and `reference`
 * (document prefixes are configurable, so the number format can't tell).
 */
export function orderSourceNumber(d: Pick<DocumentHeader, 'kind' | 'sourceNumber' | 'reference' | 'createdBy'>): string | null {
  if (d.kind !== 'sale' || !d.sourceNumber) return null;
  return d.sourceNumber === d.reference || d.createdBy === ORDER_INVOICE_CREATOR ? d.sourceNumber : null;
}

/** Business-rule codes the documents API answers with (409). */
export const DOCUMENT_ERROR_CODES = {
  /** Only open documents (draft / pending-review) can be edited / deleted / posted. */
  notDraft: 'DOCUMENT_NOT_DRAFT',
  alreadyPosted: 'DOCUMENT_ALREADY_POSTED',
  /** Convert refused while the source isn't posted yet (e.g. a purchase still pending review). */
  notPosted: 'DOCUMENT_NOT_POSTED',
  cancelled: 'DOCUMENT_CANCELLED',
  completed: 'DOCUMENT_COMPLETED',
  /** Cancel refused while a return of this document is still active — cancel the return first. */
  hasReturns: 'DOCUMENT_HAS_RETURNS',
  /** Credit sale would push the customer past their credit limit. */
  creditLimitExceeded: 'CREDIT_LIMIT_EXCEEDED',
  /** Receive refused — the document was already received. */
  alreadyReceived: 'ALREADY_RECEIVED',
  /** Receive refused — every line's received quantity was 0. */
  nothingReceived: 'NOTHING_RECEIVED',
  /** A purchase-return must be received from the warehouse, not posted directly. */
  returnNeedsReceipt: 'RETURN_NEEDS_RECEIPT',
} as const;

/** One received line: the keeper sets the real quantity (and a reason for returns). */
export interface ReceiveLinePayload {
  lineNo: number;
  /** Actual quantity that arrived (0 ≤ receivedQty ≤ ordered qty). 0 drops the line. */
  receivedQty: number;
  /** Required for every received line of a purchase-return. */
  reason?: string;
}

/**
 * Preset reasons a keeper picks when receiving a purchase-return line (why the
 * goods are going back). The last entry, "أخرى", switches to a free-text box.
 */
export const RETURN_RECEIPT_REASONS = ['تالف', 'منتهي الصلاحية', 'غير مطابق للمواصفات', 'فائض عن الحاجة', 'خطأ في الطلب', 'أخرى'] as const;
export type ReturnReceiptReason = (typeof RETURN_RECEIPT_REASONS)[number];
export const RETURN_REASON_OTHER: ReturnReceiptReason = 'أخرى';

/** `POST warehouses/:id/documents/:docId/receive`. */
export interface ReceivePayload {
  /** Arrival date (YYYY-MM-DD). */
  receivedDate: string;
  /** Only the lines that actually arrived (0-qty lines are dropped). */
  lines: ReceiveLinePayload[];
}

export interface DocLinePayload {
  itemId: string;
  qty: number;
  price: number;
  discountPct: number;
}

export interface DocumentPayload {
  kind: DocKind;
  date: string;
  dueDate: string | null;
  partyId: string | null;
  warehouseId: string;
  toWarehouseId: string | null;
  reference: string;
  /** Always null — see `DocumentHeader.reason`. */
  reason: null;
  paymentMethod: DocPaymentMethod | null;
  lines: DocLinePayload[];
  discount: number;
  taxPct: number;
  paid: number;
  notes: string;
  channel?: 'erp' | 'pos';
  /**
   * Post immediately after saving (otherwise saved as draft). Ignored by the
   * server for review-flow kinds — they are always saved as `pending-review`.
   */
  post: boolean;
}

/** `GET documents/stats?kind=` — totals for the same filters as the list. */
export interface DocumentStats {
  count: number;
  draft: number;
  /** Purchase invoices waiting for the warehouse manager. */
  pendingReview: number;
  posted: number;
  completed: number;
  cancelled: number;
  /** Sum of totals of non-cancelled documents. */
  total: number;
  paid: number;
  remaining: number;
  totalQty: number;
}

// ── Per-kind behaviour ──

export type PartyRole = 'customer' | 'supplier';
/** Which item price pre-fills a new line. `cost` = purchase price used as valuation. */
export type PriceSource = 'sale' | 'purchase' | 'cost';
/**
 * Stock effect when posted: `out` / `in` on the warehouse, `move` from
 * warehouse to destination at once,
 * `reserve` holds qty, `none` for quotations.
 */
export type StockEffect = 'out' | 'in' | 'move' | 'reserve' | 'none';

export interface DocKindConfig {
  kind: DocKind;
  /** Nav route of the kind's screen. */
  route: string;
  /** Plural / screen title. */
  title: string;
  /** "فاتورة بيع" — used in buttons and headings. */
  singular: string;
  /** Number prefix. */
  prefix: string;
  icon: IconName;
  party: PartyRole | null;
  /** Party is mandatory (credit is impossible without one). */
  partyRequired: boolean;
  /** Uses a destination warehouse. */
  transfer: boolean;
  priceSource: PriceSource;
  /** Shows discount, VAT and payment. */
  financial: boolean;
  stock: StockEffect;
  /** Label of `dueDate` (null → hidden). */
  dueDateLabel: string | null;
  /** Labels for statuses where the generic wording doesn't fit. */
  statusLabels?: Partial<Record<DocStatus, string>>;
  /** Follow-up action on a posted document (posted → completed). */
  completeAction?: { label: string; icon: IconName; hint: string };
  /** Kinds a posted document can be converted into. */
  convertTo?: readonly DocKind[];
  /**
   * Saved documents wait for the warehouse manager (`pending-review`) instead
   * of being drafts, and can't be posted on save — only activated by review.
   */
  reviewFlow?: boolean;
}

const SALE_LIKE = { party: 'customer', priceSource: 'sale', financial: true } as const;
const PURCHASE_LIKE = { party: 'supplier', priceSource: 'purchase', financial: true } as const;
const STOCK_ONLY = {
  party: null,
  partyRequired: false,
  priceSource: 'cost',
  financial: false,
  dueDateLabel: null,
} as const;

export const DOC_KIND_CONFIG: Record<DocKind, DocKindConfig> = {
  quotation: {
    kind: 'quotation',
    route: '/invoices/quotations',
    title: 'عروض الأسعار',
    singular: 'عرض سعر',
    prefix: 'QT',
    icon: 'file-percent',
    ...SALE_LIKE,
    partyRequired: true,
    transfer: false,
    stock: 'none',
    dueDateLabel: 'صالح حتى',
    statusLabels: { posted: 'معتمد', completed: 'تحوّل لفاتورة' },
    convertTo: ['sale'],
  },
  sale: {
    kind: 'sale',
    route: '/invoices/sales',
    title: 'فواتير المبيعات',
    singular: 'فاتورة بيع',
    prefix: 'SI',
    icon: 'tag',
    ...SALE_LIKE,
    partyRequired: false,
    transfer: false,
    stock: 'out',
    dueDateLabel: 'تاريخ الاستحقاق',
    convertTo: ['sale-return'],
  },
  purchase: {
    kind: 'purchase',
    route: '/invoices/purchases',
    title: 'فواتير المشتريات',
    singular: 'فاتورة شراء',
    prefix: 'PI',
    icon: 'cart',
    ...PURCHASE_LIKE,
    partyRequired: true,
    transfer: false,
    stock: 'in',
    dueDateLabel: 'تاريخ الاستحقاق',
    convertTo: ['purchase-return'],
    reviewFlow: true,
  },
  'sale-return': {
    kind: 'sale-return',
    route: '/invoices/sales-returns',
    title: 'مرتجع المبيعات',
    singular: 'مرتجع بيع',
    prefix: 'SR',
    icon: 'return',
    ...SALE_LIKE,
    partyRequired: false,
    transfer: false,
    stock: 'in',
    dueDateLabel: null,
  },
  'purchase-return': {
    kind: 'purchase-return',
    route: '/invoices/purchase-returns',
    title: 'مرتجع المشتريات',
    singular: 'مرتجع شراء',
    prefix: 'PR',
    icon: 'return',
    ...PURCHASE_LIKE,
    partyRequired: true,
    transfer: false,
    stock: 'out',
    dueDateLabel: null,
  },
  transfer: {
    kind: 'transfer',
    route: '/invoices/transfers',
    title: 'تحويلات المخازن',
    singular: 'تحويل مخزني',
    prefix: 'TR',
    icon: 'swap',
    ...STOCK_ONLY,
    transfer: true,
    stock: 'move',
    statusLabels: { posted: 'تم التحويل' },
  },
  reservation: {
    kind: 'reservation',
    route: '/pos/reservations',
    title: 'حجز الطلبيات',
    singular: 'حجز طلبية',
    prefix: 'RS',
    icon: 'calendar',
    ...SALE_LIKE,
    partyRequired: true,
    transfer: false,
    stock: 'reserve',
    dueDateLabel: 'موعد الاستلام',
    statusLabels: { posted: 'محجوز', completed: 'تم التسليم' },
    completeAction: { label: 'تسليم وإصدار فاتورة', icon: 'check', hint: 'تُصدر فاتورة بيع بالأصناف ويُخصم العربون' },
  },
};

export const DOC_KINDS = Object.keys(DOC_KIND_CONFIG) as DocKind[];

/** Kind served by a nav route (each kind has exactly one screen). */
export function docKindForRoute(route: string): DocKind | null {
  return DOC_KINDS.find((k) => DOC_KIND_CONFIG[k].route === route) ?? null;
}

// ── Display maps ──

export const DOC_STATUSES: readonly DocStatus[] = ['draft', 'pending-review', 'posted', 'completed', 'cancelled'];

/** The `DocumentStats` counter of each status (the wire keys are camelCase). */
export const DOC_STATUS_STAT: Record<DocStatus, keyof DocumentStats> = {
  draft: 'draft',
  'pending-review': 'pendingReview',
  posted: 'posted',
  completed: 'completed',
  cancelled: 'cancelled',
};

/** Count of `status` in `stats` (0 when an older server omits the counter). */
export function docStatusCount(stats: DocumentStats, status: DocStatus): number {
  return stats[DOC_STATUS_STAT[status]] ?? 0;
}

const DOC_STATUS_BASE: Record<DocStatus, StatusView> = {
  draft: { label: 'مسودة', tone: 'neutral', color: 'var(--txt3)' },
  'pending-review': { label: 'بانتظار المراجعة', tone: 'warning', color: 'var(--am)' },
  posted: { label: 'مُرحّل', tone: 'good', color: 'var(--gr)' },
  completed: { label: 'مكتمل', tone: 'info', color: 'var(--bl)' },
  cancelled: { label: 'ملغي', tone: 'danger', color: 'var(--re)' },
};

/** Status chip for a document of `kind` (kind-specific wording where configured). */
export function docStatusView(kind: DocKind, status: DocStatus): StatusView {
  const label = DOC_KIND_CONFIG[kind].statusLabels?.[status];
  return label ? { ...DOC_STATUS_BASE[status], label } : DOC_STATUS_BASE[status];
}

/** Status a newly saved (not posted) document of `kind` gets. */
export function openStatusFor(kind: DocKind): DocStatus {
  return DOC_KIND_CONFIG[kind].reviewFlow ? 'pending-review' : 'draft';
}

/** Statuses a kind can actually reach (filters / tabs). */
export function docStatusesFor(kind: DocKind): DocStatus[] {
  const cfg = DOC_KIND_CONFIG[kind];
  const hasCompleted = !!cfg.completeAction || !!cfg.statusLabels?.completed;
  const open = openStatusFor(kind);
  return DOC_STATUSES.filter((s) => (isOpenStatus(s) ? s === open : s !== 'completed' || hasCompleted));
}

export const DOC_PAYMENT_METHODS: readonly DocPaymentMethod[] = ['cash', 'card', 'wallet', 'bank', 'credit'];
export const DOC_PAYMENT_LABEL: Record<DocPaymentMethod, string> = {
  cash: 'نقدي',
  card: 'بطاقة',
  wallet: 'محفظة إلكترونية',
  bank: 'تحويل بنكي',
  credit: 'آجل',
};

// ── Maths (editor preview) ──

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function lineTotal(qty: number, price: number, discountPct: number): number {
  return round2(qty * price * (1 - Math.min(Math.max(discountPct, 0), 100) / 100));
}

export interface DocTotals {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  remaining: number;
}

/** VAT applies after the header discount. */
export function docTotals(
  lines: ReadonlyArray<Pick<DocLinePayload, 'qty' | 'price' | 'discountPct'>>,
  discount: number,
  taxPct: number,
  paid: number,
): DocTotals {
  const subtotal = round2(lines.reduce((s, l) => s + lineTotal(l.qty, l.price, l.discountPct), 0));
  const disc = round2(Math.min(Math.max(discount, 0), subtotal));
  const tax = round2(((subtotal - disc) * Math.max(taxPct, 0)) / 100);
  const total = round2(subtotal - disc + tax);
  return { subtotal, discount: disc, tax, total, remaining: round2(Math.max(total - Math.max(paid, 0), 0)) };
}
