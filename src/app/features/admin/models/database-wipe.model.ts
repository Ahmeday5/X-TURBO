/** `GET /admin/database/wipe` — the exact sentence the admin must type. */
export interface WipeConfirmation {
  confirmationText: string;
}

export interface DatabaseWipeRequest {
  /** Must equal `confirmationText` exactly. */
  confirmation: string;
  /** The signed-in admin's own password. */
  password: string;
  /** `true` only after the server failed to back up AND the admin confirmed a backup of their own. */
  skipBackup: boolean;
}

export interface WipedTable {
  table: string;
  rows: number;
}

/** `POST /admin/database/wipe` — everything ran in one transaction. */
export interface DatabaseWipeResult {
  /** Server-side `.bak` taken before deleting; `null` / empty when skipped. */
  backupFile: string | null;
  rowsDeleted: number;
  tables: WipedTable[];
  keptTables: string[];
}

/** Business codes of the wipe endpoint. */
export const WIPE_ERROR_CODES = {
  /** 422 — the typed sentence doesn't match. */
  confirmation: 'WIPE_CONFIRMATION',
  /** 422 — wrong admin password. */
  wrongPassword: 'WRONG_PASSWORD',
  /** 409 — the automatic backup failed; nothing was deleted. */
  backupFailed: 'BACKUP_FAILED',
} as const;

/** Used only if the server's sentence can't be loaded — the API still validates it. */
export const DEFAULT_WIPE_CONFIRMATION = 'امسح كل البيانات';

/** What the wipe deletes (shown before confirming). */
export const WIPED_DATA: readonly string[] = [
  'الأصناف والمجموعات',
  'العملاء والموردون وعملاء التطبيق',
  'الفواتير والسندات والقيود',
  'المخزون وحركاته',
  'الطلبات والمدفوعات',
  'التقييمات والإشعارات',
  'سجل النشاط',
];

/** What survives the wipe. Numbering restarts from 1. */
export const KEPT_DATA: readonly string[] = [
  'مستخدمو لوحة التحكم وصلاحياتهم',
  'الإعدادات (العامة والكاشير والتوصيل ومناطقه)',
  'شجرة الحسابات ومراكز التكلفة والعملات',
  'المخازن (فارغة)',
  'ماركات وموديلات السيارات',
  'الموظفون والمناديب',
];
