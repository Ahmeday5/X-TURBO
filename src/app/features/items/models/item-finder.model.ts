import { StockLevel } from './item.model';

/** One warehouse's balance of the found item. */
export interface FoundItemBalance {
  warehouseId: string;
  warehouseName: string;
  qty: number;
  reserved: number;
  available: number;
  level: StockLevel;
}

/**
 * The item returned by `GET /items/find` — what any staff member may see.
 * There is deliberately no purchase price.
 */
export interface FoundItem {
  id: string;
  /** Digits only, e.g. `00012`. */
  code: string;
  name: string;
  groupName: string | null;
  unit: string;
  barcode: string | null;
  sku: string | null;
  brand: string | null;
  salePrice: number;
  discountPercent: number;
  /** What the cashier charges (POS price, or the sale price after its discount). */
  effectivePosPrice: number;
  compatibleWith: string | null;
  description: string | null;
  isActive: boolean;
  stock: number;
  reserved: number;
  available: number;
  level: StockLevel;
  imageUrl: string | null;
  balances: FoundItemBalance[];
}

/**
 * `matches` = how many items the search hit. `item` is set only when exactly
 * one did — the finder never lists several items.
 */
export interface ItemFindResult {
  matches: number;
  item: FoundItem | null;
}

/** Shortest search the finder sends (a scanner sends the whole code at once). */
export const ITEM_FINDER_MIN_LENGTH = 2;

/** Pause after the last keystroke before searching — long enough for a slow typist. */
export const ITEM_FINDER_TYPING_DEBOUNCE_MS = 500;
