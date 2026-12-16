import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { ApiError } from '../../../../core/models/api-response.model';
import { DialogService } from '../../../../core/services/dialog.service';
import { ToastService } from '../../../../core/services/toast.service';
import { applyServerErrors } from '../../../../core/utils/api-error.util';
import { FormErrorComponent } from '../../../../shared/components/form-error/form-error.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { AppValidators } from '../../../../shared/validators/app-validators';
import { ItemGroupOption } from '../../models/item-group.model';
import { BULK_PRICE_FIELDS, BulkPricePayload, BulkPriceResult, hasPriceTarget } from '../../models/item-bulk-price.model';
import { ItemsService } from '../../services/items.service';

/**
 * Raises / lowers prices across many items in one call (`POST items/bulk-price`).
 * The user picks a percentage (±), at least one price (sale / purchase / POS),
 * and may scope to one group / active items only. A confirm step guards the
 * change because it can touch the whole catalogue. 422 messages (empty price
 * selection, zero / ≤ −100% percent) are shown by the server, under the field.
 */
@Component({
  selector: 'app-bulk-price-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ModalComponent, FormErrorComponent, IconComponent],
  templateUrl: './bulk-price-dialog.component.html',
  styleUrl: './bulk-price-dialog.component.scss',
})
export class BulkPriceDialogComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly items = inject(ItemsService);
  private readonly dialog = inject(DialogService);
  private readonly toast = inject(ToastService);

  readonly open = input.required<boolean>();
  /** Groups for the optional scope select. */
  readonly groups = input<readonly ItemGroupOption[]>([]);

  readonly closed = output<void>();
  /** The change was applied — the directory reloads. */
  readonly applied = output<BulkPriceResult>();

  protected readonly fields = BULK_PRICE_FIELDS;
  protected readonly saving = signal(false);

  protected readonly form = this.fb.group({
    percent: [0 as number, [Validators.required, AppValidators.nonZeroPercentWithinLimit()]],
    sale: [true],
    purchase: [false],
    pos: [false],
    groupId: [''],
    activeOnly: [false],
  });

  /** At least one price must be ticked — mirrors the server's first rule. */
  protected readonly noTargets = computed(() => {
    const v = this.value();
    return !hasPriceTarget(v);
  });
  private readonly value = signal(this.form.getRawValue());

  constructor() {
    this.form.valueChanges.subscribe(() => this.value.set(this.form.getRawValue()));
    effect(() => {
      if (!this.open()) return;
      untracked(() => {
        this.form.reset({ percent: 0, sale: true, purchase: false, pos: false, groupId: '', activeOnly: false });
        this.value.set(this.form.getRawValue());
      });
    });
  }

  protected close(): void {
    if (!this.saving()) this.closed.emit();
  }

  protected async submit(): Promise<void> {
    if (this.saving()) return;
    if (this.form.invalid || this.noTargets()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const payload: BulkPricePayload = {
      percent: Number(v.percent),
      sale: v.sale,
      purchase: v.purchase,
      pos: v.pos,
      groupId: v.groupId || null,
      activeOnly: v.activeOnly,
    };

    const dir = payload.percent >= 0 ? 'رفع' : 'خفض';
    const scope = payload.groupId ? this.groupName(payload.groupId) : 'كل المجموعات';
    const confirmed = await this.dialog.confirm({
      title: `${dir} الأسعار بنسبة ${Math.abs(payload.percent)}%`,
      message: `سيُطبَّق التغيير على ${this.priceLabels(payload)} في «${scope}»${
        payload.activeOnly ? ' (الأصناف المفعّلة فقط)' : ''
      }. العملية تؤثر على عدد كبير من الأصناف — هل تريد المتابعة؟`,
      confirmText: `${dir} الأسعار`,
      type: payload.percent >= 0 ? 'warning' : 'danger',
    });
    if (!confirmed) return;

    this.saving.set(true);
    this.items
      .bulkPrice(payload)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (res) => {
          this.toast.success(res.updated ? `تم تعديل ${res.updated} صنف` : 'لم يتطابق أي صنف مع الفلتر المحدد');
          this.applied.emit(res);
          this.closed.emit();
        },
        error: (err: ApiError) => {
          const rest = applyServerErrors(this.form, err);
          this.toast.error(rest || err.message);
        },
      });
  }

  private priceLabels(p: BulkPricePayload): string {
    return this.fields
      .filter((f) => p[f.key])
      .map((f) => f.label)
      .join(' و');
  }

  private groupName(id: string): string {
    return this.groups().find((g) => g.id === id)?.name ?? 'المجموعة المحددة';
  }
}
