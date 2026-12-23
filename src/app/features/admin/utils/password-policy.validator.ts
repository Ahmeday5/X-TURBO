import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { PASSWORD_MIN_LENGTH } from '../models/user.model';

/**
 * Enforces the password policy: at least `PASSWORD_MIN_LENGTH` characters of
 * any kind. The error payload is a ready Arabic message (what is wrong, the
 * rule, an example), so `<app-form-error>` shows it as-is.
 */
export function passwordPolicyValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = (control.value as string | null) ?? '';
    if (!value || value.length >= PASSWORD_MIN_LENGTH) return null;
    return {
      passwordPolicy: `كلمة المرور قصيرة (${value.length} من ${PASSWORD_MIN_LENGTH}) — اكتب ${PASSWORD_MIN_LENGTH} أحرف أو أرقام على الأقل، مثال: abc123`,
    };
  };
}

/**
 * For a "confirm" control: must equal its sibling `password`. Re-run it when
 * the password changes (`confirm.updateValueAndValidity()`).
 */
export function sameAsPasswordValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value ?? '';
    const pw = control.parent?.get('password')?.value ?? '';
    return value && value !== pw ? { mismatch: 'كلمتا المرور غير متطابقتين' } : null;
  };
}
