import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { hasErrorCode } from '../../../../core/http/api-error-codes';
import { ApiError } from '../../../../core/models/api-response.model';
import { apiErrorToMessage, RowErrors, splitIndexedErrors } from '../../../../core/utils/api-error.util';
import { ToastService } from '../../../../core/services/toast.service';
import { DrawerComponent } from '../../../../shared/components/drawer/drawer.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ProductThumbComponent } from '../../../../shared/components/product-thumb/product-thumb.component';
import { createQueryResource } from '../../../../shared/list/query-resource';
import { formatInteger, formatMoney } from '../../../../shared/utils/format.util';
import {
  DOC_KIND_CONFIG,
  DOCUMENT_ERROR_CODES,
  Document,
  ReceiveLinePayload,
  ReceivePayload,
  RETURN_REASON_OTHER,
  RETURN_RECEIPT_REASONS,
} from '../../../documents/models/document.model';
import { WarehousesService } from '../../services/warehouses.service';

/** Editable state of one document line while the keeper records what arrived. */
interface ReceiveRow {
  lineNo: number;
  itemId: string;
  code: string;
  name: string;
  unit: string;
  imageUrl: string | null;
  /** Ordered (requested) quantity — the cap. */
  qty: number;
  price: number;
  /** What the keeper types arrived. */
  receivedQty: number;
  /** Chosen preset reason (returns only); '' until picked. */
  reason: string;
  /** Free text when `reason === 'أخرى'`. */
  reasonOther: string;
}

/** Today in `YYYY-MM-DD` (local). */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The warehouse keeper's receiving editor for one purchase invoice or
 * purchase-return. Lines are read-only except `receivedQty` (0 ≤ it ≤ ordered)
 * and — for a return — a reason per received line (preset list + "أخرى").
 * Lines received as 0 are dropped. On success the document posts on the real
 * quantities and leaves the queue (`received` is emitted).
 */
@Component({
  selector: 'app-receive-editor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, DrawerComponent, IconComponent, ProductThumbComponent],
  templateUrl: './receive-editor.component.html',
  styleUrl: './receive-editor.component.scss',
})
export class ReceiveEditorComponent {
  private readonly api = inject(WarehousesService);
  private readonly toast = inject(ToastService);

  readonly warehouseId = input.required<string>();
  /** The document to receive, or `null` when the drawer is closed. */
  readonly documentId = input<string | null>(null);

  readonly closed = output<void>();
  /** The document was received and left the queue — the list reloads. */
  readonly received = output<void>();

  protected readonly reasons = RETURN_RECEIPT_REASONS;
  protected readonly otherReason = RETURN_REASON_OTHER;
  protected readonly money = formatMoney;
  protected readonly int = formatInteger;

  protected readonly open = computed(() => !!this.documentId());

  /** Loads the full document whenever one is opened. */
  protected readonly doc = createQueryResource(
    computed(() => (this.documentId() ? ([this.warehouseId(), this.documentId()!] as const) : null)),
    (key) => this.api.documentForReceiving(key![0], key![1]),
    { enabled: (key) => !!key, errorMessage: 'تعذّر تحميل المستند' },
  );

  protected readonly isReturn = computed(() => this.doc.value()?.kind === 'purchase-return');
  protected readonly kindLabel = computed(() => {
    const d = this.doc.value();
    return d ? DOC_KIND_CONFIG[d.kind].singular : '';
  });

  protected readonly receivedDate = signal(today());
  protected readonly rows = signal<ReceiveRow[]>([]);
  /** Per-line server messages (422), keyed by lineNo. */
  protected readonly lineErrors = signal<Record<number, string>>({});
  protected readonly saving = signal(false);
  /** Show validation only after a submit attempt. */
  protected readonly attempted = signal(false);

  constructor() {
    // Build editable rows from the loaded document.
    effect(() => {
      const d = this.doc.value();
      untracked(() => {
        if (!d || d.id !== this.documentId()) return;
        this.receivedDate.set(d.receivedDate ?? today());
        this.rows.set(d.lines.map((l) => this.toRow(l)));
        this.lineErrors.set({});
        this.attempted.set(false);
      });
    });
  }

  private toRow(l: Document['lines'][number]): ReceiveRow {
    return {
      lineNo: l.lineNo,
      itemId: l.itemId,
      code: l.code,
      name: l.name,
      unit: l.unit,
      imageUrl: l.imageUrl,
      qty: l.qty,
      price: l.price,
      // Default to the full ordered quantity — the keeper trims what's short.
      receivedQty: l.qty,
      reason: '',
      reasonOther: '',
    };
  }

  // ── Line edits ──

  protected setQty(row: ReceiveRow, raw: string): void {
    const n = Math.floor(Number(raw));
    const clamped = Number.isFinite(n) ? Math.min(Math.max(n, 0), row.qty) : 0;
    this.patch(row.lineNo, { receivedQty: clamped });
  }

  protected setReason(row: ReceiveRow, reason: string): void {
    this.patch(row.lineNo, { reason });
  }

  protected setReasonOther(row: ReceiveRow, reasonOther: string): void {
    this.patch(row.lineNo, { reasonOther });
  }

  private patch(lineNo: number, change: Partial<ReceiveRow>): void {
    this.rows.update((rows) => rows.map((r) => (r.lineNo === lineNo ? { ...r, ...change } : r)));
    // Clear the line's server error as soon as it's edited.
    if (this.lineErrors()[lineNo]) {
      this.lineErrors.update(({ [lineNo]: _drop, ...rest }) => rest);
    }
  }

  /** The effective reason text of a line (preset, or the free text for "أخرى"). */
  protected reasonText(row: ReceiveRow): string {
    return row.reason === this.otherReason ? row.reasonOther.trim() : row.reason;
  }

  /** A received line of a return still missing its reason. */
  protected reasonMissing(row: ReceiveRow): boolean {
    return this.isReturn() && row.receivedQty > 0 && !this.reasonText(row);
  }

  protected readonly totalReceived = computed(() => this.rows().reduce((s, r) => s + r.receivedQty, 0));
  protected readonly receivedLines = computed(() => this.rows().filter((r) => r.receivedQty > 0).length);
  protected readonly anyReceived = computed(() => this.receivedLines() > 0);

  // ── Submit ──

  protected submit(): void {
    if (this.saving()) return;
    this.attempted.set(true);
    const rows = this.rows();

    if (!this.receivedDate()) {
      this.toast.error('اكتب تاريخ الوصول.');
      return;
    }
    if (!this.anyReceived()) {
      this.toast.error('اكتب كمية مستلَمة لصنف واحد على الأقل.');
      return;
    }
    const missing = rows.find((r) => this.reasonMissing(r));
    if (missing) {
      this.toast.error(`اكتب سبب إرجاع السطر ${missing.lineNo}.`);
      return;
    }

    // Only lines that actually arrived; 0-qty lines are dropped.
    const lines: ReceiveLinePayload[] = rows
      .filter((r) => r.receivedQty > 0)
      .map((r) => {
        const line: ReceiveLinePayload = { lineNo: r.lineNo, receivedQty: r.receivedQty };
        if (this.isReturn()) line.reason = this.reasonText(r);
        return line;
      });
    const payload: ReceivePayload = { receivedDate: this.receivedDate(), lines };

    this.saving.set(true);
    this.api
      .receive(this.warehouseId(), this.documentId()!, payload)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.toast.success('تم استلام المستند وترحيله.');
          this.received.emit();
          this.closed.emit();
        },
        error: (err: ApiError) => this.onError(err),
      });
  }

  private onError(err: ApiError): void {
    // Already received / nothing received → the whole document, as a toast.
    if (hasErrorCode(err, DOCUMENT_ERROR_CODES.alreadyReceived)) {
      this.toast.error(err.message || 'تم استلام هذا المستند بالفعل.');
      this.received.emit();
      this.closed.emit();
      return;
    }
    if (hasErrorCode(err, DOCUMENT_ERROR_CODES.nothingReceived)) {
      this.toast.error(err.message || 'لم تُسجَّل أي كمية مستلَمة.');
      return;
    }
    // Per-line 422 (`lines[0].receivedQty` / `lines[0].reason`) → under each line.
    // The payload sends only the arrived lines, so index i maps to the i-th sent line.
    const { rows: rowErrors, rest } = splitIndexedErrors(err.fieldErrors, 'lines');
    if (rowErrors.size) {
      const sent = this.rows().filter((r) => r.receivedQty > 0);
      const byLine: Record<number, string> = {};
      for (const [i, fields] of rowErrors) {
        const lineNo = sent[i]?.lineNo;
        const msg = Object.values(fields as RowErrors)[0];
        if (lineNo && msg) byLine[lineNo] = msg;
      }
      this.lineErrors.set(byLine);
    }
    this.toast.error(apiErrorToMessage({ ...err, fieldErrors: rest }, err.message));
  }

  protected close(): void {
    if (!this.saving()) this.closed.emit();
  }
}
