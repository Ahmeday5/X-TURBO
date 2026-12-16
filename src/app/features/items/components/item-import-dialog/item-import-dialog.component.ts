import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { ApiError } from '../../../../core/models/api-response.model';
import { ToastService } from '../../../../core/services/toast.service';
import { apiErrorToMessage } from '../../../../core/utils/api-error.util';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { IMPORT_ACCEPT, ImportReport } from '../../models/item-import.model';
import { ItemsService } from '../../services/items.service';

/** A finished run: the report plus whether it was a preview (dryRun). */
interface RunResult {
  report: ImportReport;
  dryRun: boolean;
}

/**
 * Imports items from an Excel sheet (`POST items/import`). The user picks an
 * `.xlsx`, previews it (`dryRun=true` — nothing saved), then runs the real
 * import. The report (errors / warnings / counts) is shown either way; a report
 * with `success:false` means the file was rejected and nothing was written.
 * A rejected upload (422 `FILE_*`) is shown as a message.
 */
@Component({
  selector: 'app-item-import-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalComponent, IconComponent],
  templateUrl: './item-import-dialog.component.html',
  styleUrl: './item-import-dialog.component.scss',
})
export class ItemImportDialogComponent {
  private readonly items = inject(ItemsService);
  private readonly toast = inject(ToastService);

  readonly open = input.required<boolean>();

  readonly closed = output<void>();
  /** A real (non-dryRun) import succeeded and wrote data — the directory reloads. */
  readonly imported = output<ImportReport>();

  protected readonly accept = IMPORT_ACCEPT;

  protected readonly file = signal<File | null>(null);
  /** 'preview' | 'import' while running, else null. */
  protected readonly running = signal<'preview' | 'import' | null>(null);
  protected readonly uploadPercent = signal<number | null>(null);
  protected readonly result = signal<RunResult | null>(null);
  /** A rejected upload (bad file type / unreadable). */
  protected readonly uploadError = signal<string | null>(null);

  protected readonly report = computed(() => this.result()?.report ?? null);
  protected readonly busy = computed(() => this.running() !== null);
  /** Counts worth showing (hide the zero rows for a cleaner report). */
  protected readonly counts = computed(() => {
    const r = this.report();
    if (!r) return [];
    const rows: Array<[string, number]> = [
      ['إجمالي الصفوف', r.totalItems],
      ['أصناف جديدة', r.newItems],
      ['أصناف متخطّاة', r.skippedItems],
      ['مجموعات جديدة', r.newGroups],
      ['مخازن جديدة', r.newWarehouses],
      ['مستندات رصيد افتتاحي', r.openingStockDocuments],
    ];
    return rows.filter(([, v]) => v > 0);
  });

  constructor() {
    effect(() => {
      if (this.open()) return;
      untracked(() => this.reset());
    });
  }

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0] ?? null;
    this.file.set(chosen);
    this.result.set(null);
    this.uploadError.set(null);
  }

  protected clearFile(): void {
    this.file.set(null);
    this.result.set(null);
    this.uploadError.set(null);
  }

  protected preview(): void {
    this.run(true);
  }

  protected runImport(): void {
    this.run(false);
  }

  private run(dryRun: boolean): void {
    const file = this.file();
    if (!file || this.busy()) return;
    this.running.set(dryRun ? 'preview' : 'import');
    this.uploadPercent.set(null);
    this.uploadError.set(null);

    this.items.import(file, dryRun).subscribe({
      next: (event) => {
        if (event.kind === 'progress') {
          this.uploadPercent.set(event.percent);
          return;
        }
        this.running.set(null);
        this.result.set({ report: event.value, dryRun });
        if (!dryRun && event.value.success) {
          this.toast.success(`تم استيراد ${event.value.newItems} صنف`);
          this.imported.emit(event.value);
        } else if (!event.value.success) {
          this.toast.error('تعذّر استيراد الملف — راجِع الأخطاء بالأسفل.');
        }
      },
      error: (err: ApiError) => {
        this.running.set(null);
        this.uploadError.set(apiErrorToMessage(err, 'تعذّر رفع الملف'));
      },
    });
  }

  protected close(): void {
    if (!this.busy()) this.closed.emit();
  }

  private reset(): void {
    this.file.set(null);
    this.running.set(null);
    this.uploadPercent.set(null);
    this.result.set(null);
    this.uploadError.set(null);
  }
}
