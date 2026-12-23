import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { finalize } from 'rxjs';
import { ListQuery } from '../../../../core/models/list-query.model';
import { ToastService } from '../../../../core/services/toast.service';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { todayIsoDate } from '../../../../shared/utils/date-iso.util';
import { downloadBlob } from '../../../../shared/utils/download.util';
import { formatInteger } from '../../../../shared/utils/format.util';
import { ITEMS_EXPORT_MAX_ROWS, ItemsExportPhase, ItemsExportScope, ItemsExportService } from '../../services/items-export.service';
import { ItemsService } from '../../services/items.service';
import { GROUPS_SHEET_NAME, ITEMS_SHEET_NAME } from '../../utils/items-workbook';

type ScopeKind = ItemsExportScope['kind'];

/**
 * Export the items directory to Excel: this page, every page, or a page
 * range — always with the current search / filters / sort. The file holds
 * every item field and a groups sheet, so it can be edited and imported back.
 * Also offers the server's SKU sheet (bulk code change).
 */
@Component({
  selector: 'app-item-export-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalComponent, IconComponent],
  templateUrl: './item-export-dialog.component.html',
  styleUrl: './item-export-dialog.component.scss',
})
export class ItemExportDialogComponent {
  private readonly exporter = inject(ItemsExportService);
  private readonly items = inject(ItemsService);
  private readonly toast = inject(ToastService);

  readonly open = input(false);
  /** The directory's current query (search, filters, sort, page, page size). */
  readonly query = input.required<ListQuery>();
  /** Matching items and pages, as the directory shows them. */
  readonly count = input(0);
  readonly totalPages = input(0);
  /** Items on the page on screen. */
  readonly pageItems = input(0);
  /** Search / filters are active — the export follows them. */
  readonly filtered = input(false);

  readonly closed = output<void>();

  protected readonly integer = formatInteger;
  protected readonly itemsSheet = ITEMS_SHEET_NAME;
  protected readonly groupsSheet = GROUPS_SHEET_NAME;
  protected readonly maxRows = ITEMS_EXPORT_MAX_ROWS;

  protected readonly scope = signal<ScopeKind>('page');
  protected readonly from = signal(1);
  protected readonly to = signal(1);
  protected readonly phase = signal<ItemsExportPhase | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly downloadingSkuSheet = signal(false);

  protected readonly busy = computed(() => this.phase() !== null);

  /** Problem with the page range, phrased as: what's wrong — the rule — an example. */
  protected readonly rangeError = computed<string | null>(() => {
    if (this.scope() !== 'range') return null;
    const max = Math.max(1, this.totalPages());
    const from = this.from();
    const to = this.to();
    const example = `مثال: من 1 إلى ${Math.min(max, 3)}`;
    if (!Number.isInteger(from) || !Number.isInteger(to)) return `رقم الصفحة رقم صحيح بدون كسور — ${example}`;
    if (from < 1 || to < 1) return `أول صفحة هي 1 — ${example}`;
    if (from > max || to > max) return `عدد الصفحات ${formatInteger(max)} فقط — اختر صفحات من 1 إلى ${formatInteger(max)}`;
    if (from > to) return `صفحة البداية (${from}) بعد صفحة النهاية (${to}) — ${example}`;
    return null;
  });

  /** Rows the chosen scope will export (approximate for the last page of a range). */
  protected readonly estimate = computed(() => {
    const size = this.query().pageSize;
    switch (this.scope()) {
      case 'page':
        return this.pageItems();
      case 'all':
        return Math.min(this.count(), ITEMS_EXPORT_MAX_ROWS);
      case 'range':
        return this.rangeError() ? 0 : Math.min(this.count() - (this.from() - 1) * size, (this.to() - this.from() + 1) * size);
    }
  });

  protected readonly canExport = computed(() => !this.busy() && !this.rangeError() && this.estimate() > 0);

  constructor() {
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        const current = this.query().pageIndex;
        this.scope.set('page');
        this.from.set(1);
        this.to.set(Math.max(1, Math.min(current, this.totalPages())));
        this.error.set(null);
      });
    });
  }

  protected setNumber(target: 'from' | 'to', raw: string): void {
    (target === 'from' ? this.from : this.to).set(raw === '' ? Number.NaN : Number(raw));
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
  }

  protected async export(): Promise<void> {
    if (!this.canExport()) return;
    const scope: ItemsExportScope =
      this.scope() === 'range' ? { kind: 'range', from: this.from(), to: this.to() } : { kind: this.scope() as 'page' | 'all' };
    this.error.set(null);
    try {
      const result = await this.exporter.export(this.query(), scope, (phase) => this.phase.set(phase));
      this.toast.success(`تم تصدير ${formatInteger(result.items)} صنف و${formatInteger(result.groups)} مجموعة إلى Excel`);
      this.closed.emit();
    } catch {
      // The HTTP error itself is already reported by the error interceptor.
      this.error.set('تعذّر تجهيز الملف — تحقق من الاتصال ثم أعد المحاولة');
    } finally {
      this.phase.set(null);
    }
  }

  /** The server's SKU sheet: fill the yellow «الكود الجديد» column only; «كود السيستم» identifies the item. */
  protected downloadSkuSheet(): void {
    this.downloadingSkuSheet.set(true);
    this.items
      .skuSheet()
      .pipe(finalize(() => this.downloadingSkuSheet.set(false)))
      .subscribe((blob) => downloadBlob(blob, `شيت-أكواد-الأصناف-${todayIsoDate()}.xlsx`));
  }
}
