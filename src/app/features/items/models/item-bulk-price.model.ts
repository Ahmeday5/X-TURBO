/** Wire contract of the bulk price-change action (`POST items/bulk-price`). */

/** Which prices a bulk change touches — at least one must be `true`. */
export interface BulkPriceTargets {
  /** The app sale price. */
  sale: boolean;
  /** The purchase (cost) price. */
  purchase: boolean;
  /** The cashier POS price — only items with an explicit `posPrice` are affected. */
  pos: boolean;
}

export interface BulkPricePayload extends BulkPriceTargets {
  /** Percentage change: `> 0` raises, `< 0` lowers. Must be non-zero and `> -100`. */
  percent: number;
  /** Limit to one group (`null` = every group). */
  groupId: string | null;
  /** Only active items. */
  activeOnly: boolean;
}

/** `{ matched, updated }` — how many items matched the filter and how many were changed. */
export interface BulkPriceResult {
  matched: number;
  updated: number;
}

/** A bulk change touches at least one price. */
export function hasPriceTarget(t: BulkPriceTargets): boolean {
  return t.sale || t.purchase || t.pos;
}

/** The three selectable prices, in display order. */
export const BULK_PRICE_FIELDS: ReadonlyArray<{ key: keyof BulkPriceTargets; label: string; hint: string }> = [
  { key: 'sale', label: 'سعر البيع (التطبيق)', hint: 'السعر الظاهر للعميل في التطبيق' },
  { key: 'purchase', label: 'سعر الشراء', hint: 'تكلفة الشراء' },
  { key: 'pos', label: 'سعر نقطة البيع', hint: 'يتغيّر فقط للأصناف التي لها سعر نقطة بيع صريح' },
];
