import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { withSilentErrors, withSkipLoader } from '../../../core/http/http-context.tokens';
import { ApiService } from '../../../core/services/api.service';
import { ItemFindResult } from '../models/item-finder.model';

/**
 * Single-item lookup open to every dashboard user — unlike the catalogue
 * (`ItemsService`), which is Admin only.
 */
@Injectable({ providedIn: 'root' })
export class ItemFinderService {
  private readonly api = inject(ApiService);

  /**
   * Exact code (legacy `IT-00012` accepted), barcode or SKU → that item;
   * otherwise a name search that returns the item only when it is the one match.
   * Errors are silent: the page shows them inline.
   */
  find(search: string): Observable<ItemFindResult> {
    return this.api.get<ItemFindResult>(API_ENDPOINTS.items.find, {
      params: { search: search.trim() },
      context: withSilentErrors(withSkipLoader()),
    });
  }
}
