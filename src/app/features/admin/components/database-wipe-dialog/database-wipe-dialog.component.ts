import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { hasErrorCode } from '../../../../core/http/api-error-codes';
import { ApiError } from '../../../../core/models/api-response.model';
import { FormErrorComponent } from '../../../../shared/components/form-error/form-error.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ModalComponent } from '../../../../shared/components/modal/modal.component';
import { PasswordInputComponent } from '../../../../shared/components/password-input/password-input.component';
import { formatInteger } from '../../../../shared/utils/format.util';
import {
  DatabaseWipeResult,
  DEFAULT_WIPE_CONFIRMATION,
  KEPT_DATA,
  WIPE_ERROR_CODES,
  WIPED_DATA,
} from '../../models/database-wipe.model';
import { DatabaseAdminService } from '../../services/database-admin.service';

type Step = 'confirm' | 'backup-failed' | 'done';

/** Tables listed in the result before "show all". */
const RESULT_TABLES_PREVIEW = 8;

/**
 * Wipes all business data (Admin only), in three steps:
 *
 *  1. confirm — what is deleted / kept, the exact sentence to type, the
 *     admin's password; «مسح نهائي» stays disabled until the sentence matches.
 *  2. backup-failed — the server couldn't take its automatic backup and
 *     deleted nothing. The admin may retry without it (`skipBackup`) only
 *     after confirming, a second time, that they took a backup themselves.
 *  3. done — backup file name and deleted row count; leaving clears every
 *     client cache and reloads the app on the dashboard.
 */
@Component({
  selector: 'app-database-wipe-dialog',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ModalComponent, FormErrorComponent, IconComponent, PasswordInputComponent],
  templateUrl: './database-wipe-dialog.component.html',
  styleUrl: './database-wipe-dialog.component.scss',
})
export class DatabaseWipeDialogComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(DatabaseAdminService);

  readonly open = input(false);
  readonly closed = output<void>();

  protected readonly wiped = WIPED_DATA;
  protected readonly kept = KEPT_DATA;
  protected readonly integer = formatInteger;

  protected readonly step = signal<Step>('confirm');
  protected readonly sentence = signal(DEFAULT_WIPE_CONFIRMATION);
  protected readonly loadingSentence = signal(false);
  protected readonly running = signal(false);
  /** Error that belongs to no field (403, network…). */
  protected readonly error = signal<string | null>(null);
  /** Server message of the failed backup (step 2). */
  protected readonly backupError = signal<string | null>(null);
  protected readonly result = signal<DatabaseWipeResult | null>(null);
  protected readonly showAllTables = signal(false);

  protected readonly form = this.fb.group({
    confirmation: ['', Validators.required],
    password: ['', Validators.required],
  });
  /** Step 2: "I took a backup myself" — the second confirmation before `skipBackup`. */
  protected readonly ownBackup = this.fb.control(false);

  private readonly typed = toSignal(this.form.controls.confirmation.valueChanges, { initialValue: '' });
  private readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });
  private readonly ownBackupChecked = toSignal(this.ownBackup.valueChanges, { initialValue: false });

  protected readonly sentenceMatches = computed(() => this.typed().trim() === this.sentence());
  protected readonly canWipe = computed(
    () => this.sentenceMatches() && !!this.password() && !this.running() && !this.loadingSentence(),
  );
  protected readonly canSkipBackup = computed(() => this.ownBackupChecked() && !this.running());

  protected readonly resultTables = computed(() => {
    const tables = [...(this.result()?.tables ?? [])].filter((t) => t.rows > 0).sort((a, b) => b.rows - a.rows);
    return this.showAllTables() ? tables : tables.slice(0, RESULT_TABLES_PREVIEW);
  });
  protected readonly hiddenTables = computed(
    () => (this.result()?.tables ?? []).filter((t) => t.rows > 0).length - RESULT_TABLES_PREVIEW,
  );

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.start());
    });
  }

  /** Paste is blocked in the sentence box: it must be typed deliberately. */
  protected blockPaste(event: ClipboardEvent): void {
    event.preventDefault();
  }

  protected close(): void {
    if (this.running()) return;
    // The data is gone: never return to screens that still show it.
    if (this.step() === 'done') {
      this.finish();
      return;
    }
    this.closed.emit();
  }

  protected submit(): void {
    if (!this.canWipe()) {
      this.form.markAllAsTouched();
      return;
    }
    this.run(false);
  }

  protected retryWithoutBackup(): void {
    if (this.canSkipBackup()) this.run(true);
  }

  protected backToForm(): void {
    this.step.set('confirm');
    this.backupError.set(null);
    this.ownBackup.reset(false);
  }

  protected finish(): void {
    this.api.resetClientStateAndGoHome();
  }

  private start(): void {
    this.step.set('confirm');
    this.form.reset();
    this.ownBackup.reset(false);
    this.error.set(null);
    this.backupError.set(null);
    this.result.set(null);
    this.showAllTables.set(false);

    this.loadingSentence.set(true);
    this.api
      .confirmationText()
      .pipe(finalize(() => this.loadingSentence.set(false)))
      .subscribe({
        next: (r) => this.sentence.set(r.confirmationText?.trim() || DEFAULT_WIPE_CONFIRMATION),
        error: (err: ApiError) => this.error.set(err.message),
      });
  }

  private run(skipBackup: boolean): void {
    const { confirmation, password } = this.form.getRawValue();
    this.error.set(null);
    this.running.set(true);
    this.api
      .wipe({ confirmation: confirmation.trim(), password, skipBackup })
      .pipe(finalize(() => this.running.set(false)))
      .subscribe({
        next: (result) => {
          this.result.set(result);
          this.step.set('done');
        },
        error: (err: ApiError) => this.onError(err),
      });
  }

  private onError(err: ApiError): void {
    if (hasErrorCode(err, WIPE_ERROR_CODES.backupFailed)) {
      this.backupError.set(err.message);
      this.step.set('backup-failed');
      return;
    }
    // A field error sends the admin back to the form, under the right field.
    this.step.set('confirm');
    if (hasErrorCode(err, WIPE_ERROR_CODES.confirmation)) {
      this.setFieldError('confirmation', err.message || 'جملة التأكيد غير مطابقة — اكتبها كما هي بالضبط');
    } else if (hasErrorCode(err, WIPE_ERROR_CODES.wrongPassword)) {
      this.setFieldError('password', err.message || 'كلمة المرور غير صحيحة — اكتب كلمة مرور حسابك الحالي');
    } else if (err.status === 403) {
      this.error.set('مسح قاعدة البيانات متاح لمدير النظام فقط');
    } else {
      this.error.set(err.message);
    }
  }

  private setFieldError(field: 'confirmation' | 'password', message: string): void {
    const control = this.form.controls[field];
    control.setErrors({ server: message });
    control.markAsTouched();
  }
}
