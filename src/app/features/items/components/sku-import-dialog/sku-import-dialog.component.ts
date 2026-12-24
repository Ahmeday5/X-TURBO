import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { finalize } from 'rxjs';
import { ApiError } from '../../../../core/models/api-response.model';
import { ToastService } from '../../../../core/services/toast.service';
import { apiErrorToMessage } from '../../../../core/utils/api-error.util';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { todayIsoDate } from '../../../../shared/utils/date-iso.util';
import { downloadBlob } from '../../../../shared/utils/download.util';
import { formatInteger } from '../../../../shared/utils/format.util';
import { IMPORT_ACCEPT } from '../../models/item-import.model';
import { SKU_MAX_LENGTH, SkuImportReport } from '../../models/sku-import.model';
import { ItemsService } from '../../services/items.service';

/** A finished run: the report plus whether it was a preview (dryRun). */
interface RunResult {
  report: SkuImportReport;
  dryRun: boolean;
  /** The file the run was made with — «تنفيذ» needs a passing preview of the file picked now. */
  file: File;
}

/** Changes listed at once; the search box narrows the rest. */
const CHANGES_SHOWN = 300;

/**
 * Bulk code change from the server's SKU sheet:
 * 1. download the sheet (every item, a yellow «الكود الجديد» column),
 * 2. fill the new codes in Excel,
 * 3. upload it as a preview (`dryRun=true`, nothing saved) and check old → new,
 * 4. apply the same file (`dryRun=false`).
 * One bad row rejects the whole file (`success:false`, reasons in `errors`), so
 * «تنفيذ» unlocks only after a passing preview of the file currently picked.
 */
@Component({
  selector: 'app-sku-import-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalComponent, IconComponent],
  templateUrl: './sku-import-dialog.component.html',
  styleUrl: './sku-import-dialog.component.scss',
})
export class SkuImportDialogComponent {
  private readonly items = inject(ItemsService);
  private readonly toast = inject(ToastService);

  readonly open = input.required<boolean>();

  readonly closed = output<void>();
  /** A real run changed at least one code — the directory reloads. */
  readonly applied = output<SkuImportReport>();

  protected readonly accept = IMPORT_ACCEPT;
  protected readonly maxLength = SKU_MAX_LENGTH;
  protected readonly integer = formatInteger;
  protected readonly shownLimit = CHANGES_SHOWN;

  protected readonly file = signal<File | null>(null);
  protected readonly downloading = signal(false);
  /** 'preview' | 'apply' while uploading, else null. */
  protected readonly running = signal<'preview' | 'apply' | null>(null);
  protected readonly uploadPercent = signal<number | null>(null);
  protected readonly result = signal<RunResult | null>(null);
  /** A rejected upload (bad file type / unreadable / network). */
  protected readonly uploadError = signal<string | null>(null);
  protected readonly filter = signal('');

  protected readonly report = computed(() => this.result()?.report ?? null);
  protected readonly busy = computed(() => this.running() !== null);
  /** A passing preview of the file picked now, with something to change. */
  protected readonly canApply = computed(() => {
    const r = this.result();
    return !!r && r.dryRun && r.report.success && r.report.updated > 0 && r.file === this.file() && !this.busy();
  });

  protected readonly counts = computed(() => {
    const r = this.report();
    if (!r) return [];
    const done = this.result()?.dryRun === false;
    return [
      { label: done ? 'اتحدّث كودها' : 'هيتحدّث كودها', value: r.updated, tone: 'ok' },
      { label: 'نفس كودها الحالي', value: r.unchanged, tone: '' },
      { label: 'اتسابت فاضية', value: r.leftEmpty, tone: '' },
    ];
  });

  protected readonly filteredChanges = computed(() => {
    const r = this.report();
    if (!r) return [];
    const q = this.filter().trim().toLowerCase();
    if (!q) return r.changes;
    return r.changes.filter((c) =>
      [c.systemCode, c.name, c.oldSku ?? '', c.newSku].some((v) => v.toLowerCase().includes(q)),
    );
  });

  protected readonly shownChanges = computed(() => this.filteredChanges().slice(0, CHANGES_SHOWN));

  constructor() {
    effect(() => {
      if (this.open()) return;
      untracked(() => this.reset());
    });
  }

  protected downloadSheet(): void {
    if (this.downloading()) return;
    this.downloading.set(true);
    this.items
      .skuSheet()
      .pipe(finalize(() => this.downloading.set(false)))
      .subscribe((blob) => downloadBlob(blob, `شيت-أكواد-الأصناف-${todayIsoDate()}.xlsx`));
  }

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const chosen = input.files?.[0] ?? null;
    input.value = ''; // picking the same (re-saved) file again still fires change
    if (chosen && !/\.xlsx$/i.test(chosen.name)) {
      this.uploadError.set(`الملف «${chosen.name}» مش Excel بصيغة .xlsx — احفظ الشيت من Excel بصيغة .xlsx وارفعه، مثال: شيت-أكواد-الأصناف.xlsx`);
      return;
    }
    this.file.set(chosen);
    this.result.set(null);
    this.uploadError.set(null);
    this.filter.set('');
  }

  protected clearFile(): void {
    this.file.set(null);
    this.result.set(null);
    this.uploadError.set(null);
    this.filter.set('');
  }

  protected preview(): void {
    this.run(true);
  }

  protected apply(): void {
    if (this.canApply()) this.run(false);
  }

  private run(dryRun: boolean): void {
    const file = this.file();
    if (!file || this.busy()) return;
    this.running.set(dryRun ? 'preview' : 'apply');
    this.uploadPercent.set(null);
    this.uploadError.set(null);

    this.items.skuImport(file, dryRun).subscribe({
      next: (event) => {
        if (event.kind === 'progress') {
          this.uploadPercent.set(event.percent);
          return;
        }
        const report = event.value;
        this.running.set(null);
        this.filter.set('');
        this.result.set({ report, dryRun, file });
        if (!report.success) {
          this.toast.error('الشيت فيه أخطاء ومفيش ولا كود اتغيّر — صلّح الصفوف اللي تحت وارفعه تاني.');
        } else if (!dryRun) {
          this.toast.success(`تم تحديث كود ${formatInteger(report.updated)} صنف`);
          if (report.updated > 0) this.applied.emit(report);
        }
      },
      error: (err: ApiError) => {
        this.running.set(null);
        this.uploadError.set(apiErrorToMessage(err, 'تعذّر رفع الشيت — تحقق من الاتصال وأعد المحاولة'));
      },
    });
  }

  protected setFilter(value: string): void {
    this.filter.set(value);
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
    this.filter.set('');
  }
}
