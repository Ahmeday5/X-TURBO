/**
 * Wire contract of the SKU sheet upload (`POST items/sku-import`).
 *
 * The server's response schema is not published in Swagger, so the raw body is
 * read through {@link toSkuImportReport}, which accepts the likely field-name
 * variants (e.g. `oldSku` / `oldCode` / `currentCode`) and errors given either
 * as plain strings or as `{ row, message }` objects.
 */

/** One item whose code will change (preview) or changed (real run). */
export interface SkuChange {
  /** Sheet row number, when the server sends it. */
  row: number | null;
  /** «كود السيستم» — the item's own auto code. */
  systemCode: string;
  name: string;
  /** «الكود الحالي» — `null` when the item had no code before. */
  oldSku: string | null;
  newSku: string;
}

export interface SkuImportReport {
  /** `false` = the file was rejected and nothing was written (reasons in `errors`). */
  success: boolean;
  /** Items whose code changes (preview) / changed (real run). */
  updated: number;
  /** Rows given the same code the item already has. */
  unchanged: number;
  /** Rows with «الكود الجديد» left empty — not touched. */
  leftEmpty: number;
  changes: SkuChange[];
  /** Blocking problems, each with its row number when known. */
  errors: string[];
  warnings: string[];
}

type Raw = Record<string, unknown>;

const str = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** First present value among several candidate keys. */
const pick = (o: Raw, ...keys: string[]): unknown => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
};

/** A string error as-is; an object one as «صف N: message». */
function toMessage(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object') {
    const o = e as Raw;
    const msg = str(pick(o, 'message', 'error', 'reason', 'description')) ?? JSON.stringify(o);
    const row = pick(o, 'row', 'rowNumber', 'line');
    return row !== undefined ? `صف ${row}: ${msg}` : msg;
  }
  return String(e);
}

function toChange(c: unknown): SkuChange {
  const o = (c ?? {}) as Raw;
  const row = pick(o, 'row', 'rowNumber', 'line');
  return {
    row: row === undefined ? null : num(row),
    systemCode: str(pick(o, 'systemCode', 'code', 'itemCode')) ?? '—',
    name: str(pick(o, 'name', 'itemName', 'nameAr')) ?? '',
    oldSku: str(pick(o, 'oldSku', 'oldCode', 'currentSku', 'currentCode', 'old', 'from')),
    newSku: str(pick(o, 'newSku', 'newCode', 'sku', 'new', 'to')) ?? '',
  };
}

/**
 * Normalises whatever the server sent into a {@link SkuImportReport} — the
 * report itself, or the report wrapped as `{ success, data: <report> }`.
 */
export function toSkuImportReport(body: unknown): SkuImportReport {
  const outer = (body ?? {}) as Raw;
  const inner = outer['data'];
  const o = (inner && typeof inner === 'object' && !Array.isArray(inner) ? inner : outer) as Raw;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  const errors = list(o['errors']).map(toMessage);
  return {
    success: o['success'] === undefined ? errors.length === 0 : o['success'] === true,
    updated: num(o['updated']),
    unchanged: num(o['unchanged']),
    leftEmpty: num(o['leftEmpty']),
    changes: list(o['changes']).map(toChange),
    errors,
    warnings: list(o['warnings']).map(toMessage),
  };
}

/** Longest code the server accepts. */
export const SKU_MAX_LENGTH = 50;
