import { FilterOption } from '../../../shared/components/filter-select/filter-select.component';
import { StatusView } from '../../../shared/models/status-tone.model';

/** What an entry did. Anything the server can't classify is `other`. */
export type AuditOperation = 'create' | 'update' | 'delete' | 'other';

/**
 * One audit-trail row, as returned by `GET /parties/{id}/activity` and
 * `GET /audit-logs` (paged, newest first).
 */
export interface AuditLogEntry {
  id: number;
  /** ISO timestamp (UTC) — shown in Cairo time. */
  at: string;
  userId: string | null;
  userName: string | null;
  /** HTTP verb of the request (`POST`, `PUT`, `DELETE`…). */
  method: string;
  operation: AuditOperation | string;
  /** Route template, e.g. `DELETE api/parties/{id}` — the fallback when `summary` is empty. */
  action: string;
  /** `parties`, `documents`, `payments`, `vouchers`, `orders`, `users`, `settings`, … */
  entity: string;
  entityId: string | null;
  /** Ready-to-show Arabic line (may be `""` for older entries). Keeps the code + name even after a delete. */
  summary: string;
  /** JSON the request sent (passwords masked server-side), or `null`. */
  payload: string | null;
}

export const AUDIT_OPERATION_VIEW: Record<AuditOperation, StatusView> = {
  create: { label: 'إضافة', tone: 'good', color: 'var(--gr)' },
  update: { label: 'تعديل', tone: 'info', color: 'var(--bl)' },
  delete: { label: 'حذف', tone: 'danger', color: 'var(--re)' },
  other: { label: 'أخرى', tone: 'neutral', color: 'var(--txt3)' },
};

/** Operations offered as a filter (the API filters on these three). */
export const AUDIT_OPERATION_OPTIONS: readonly FilterOption[] = [
  { value: 'create', label: 'إضافة' },
  { value: 'update', label: 'تعديل' },
  { value: 'delete', label: 'حذف' },
];

/** Arabic names of the entities the API logs. Unknown entities show their raw key. */
export const AUDIT_ENTITY_LABEL: Readonly<Record<string, string>> = {
  parties: 'العملاء والموردون',
  documents: 'الفواتير والمستندات',
  payments: 'المدفوعات',
  vouchers: 'السندات',
  orders: 'الطلبات',
  users: 'المستخدمون',
  settings: 'الإعدادات',
  'app-customers': 'عملاء التطبيق',
  drivers: 'المناديب',
  database: 'قاعدة البيانات',
};

export const AUDIT_ENTITY_OPTIONS: readonly FilterOption[] = Object.entries(AUDIT_ENTITY_LABEL).map(([value, label]) => ({
  value,
  label,
}));

export function auditOperationView(operation: string): StatusView {
  return AUDIT_OPERATION_VIEW[operation as AuditOperation] ?? AUDIT_OPERATION_VIEW.other;
}

export function auditEntityLabel(entity: string): string {
  return AUDIT_ENTITY_LABEL[entity] ?? entity;
}

/** The line to show: the server's summary, or the raw action for older entries without one. */
export function auditEntryText(entry: Pick<AuditLogEntry, 'summary' | 'action'>): string {
  return entry.summary?.trim() || entry.action;
}

/** Pretty-printed payload JSON (2-space indent); the raw text when it isn't JSON; `null` when empty. */
export function formatAuditPayload(payload: string | null | undefined): string | null {
  const raw = payload?.trim();
  if (!raw || raw === '{}' || raw === 'null') return null;
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
