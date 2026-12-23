import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { withInlineHandling, withNoTimeout } from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { HttpCacheService } from '../../../core/services/http-cache.service';
import { HeldCartsService } from '../../pos/services/held-carts.service';
import { DatabaseWipeRequest, DatabaseWipeResult, WipeConfirmation } from '../models/database-wipe.model';

/** Destructive database maintenance (Admin only — the API answers 403 to anyone else). */
@Injectable({ providedIn: 'root' })
export class DatabaseAdminService {
  private readonly api = inject(ApiService);
  private readonly cache = inject(HttpCacheService);
  private readonly heldCarts = inject(HeldCartsService);
  private readonly document = inject(DOCUMENT);

  confirmationText(): Observable<WipeConfirmation> {
    return this.api.get<WipeConfirmation>(API_ENDPOINTS.adminDatabase.wipe, { context: withInlineHandling() });
  }

  /**
   * Backs up, then deletes all business data in one transaction. Errors are
   * handled by the dialog (inline). No client timeout: backup + delete can
   * take a while on a big database, and the server finishes either way.
   */
  wipe(request: DatabaseWipeRequest): Observable<DatabaseWipeResult> {
    return this.api.post<DatabaseWipeResult>(API_ENDPOINTS.adminDatabase.wipe, request, {
      context: withNoTimeout(withInlineHandling()),
    });
  }

  /**
   * After a wipe nothing cached on this device is valid: drops the HTTP cache
   * and the POS parked carts, then reloads the app on the dashboard so every
   * in-memory store (lookups, counters, badges) starts empty.
   */
  resetClientStateAndGoHome(): void {
    this.cache.clear();
    this.heldCarts.clear();
    this.document.location.assign(new URL('dashboard', this.document.baseURI).href);
  }
}
