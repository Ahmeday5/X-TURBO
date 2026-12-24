import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { withSilentErrors, withSkipLoader } from '../../../core/http/http-context.tokens';
import { PagedResponse } from '../../../core/models/api-response.model';
import { ListQuery, toListParams } from '../../../core/models/list-query.model';
import { Item, ItemPayload } from '../models/item.model';
import { BulkPricePayload, BulkPriceResult } from '../models/item-bulk-price.model';
import { ImportReport } from '../models/item-import.model';
import { SkuImportReport, toSkuImportReport } from '../models/sku-import.model';
import { UploadEvent } from '../../../core/services/api.service';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';

@Injectable({ providedIn: 'root' })
export class ItemsService {
  private readonly api = inject(ApiService);

  list(query: ListQuery): Observable<PagedResponse<Item>> {
    return this.api.get<PagedResponse<Item>>(API_ENDPOINTS.items.list, { params: toListParams(query), context: withSkipLoader() });
  }

  get(id: string): Observable<Item> {
    return this.api.get<Item>(API_ENDPOINTS.items.byId(id), { context: withSkipLoader() });
  }

  create(payload: ItemPayload): Observable<Item> {
    return this.api.post<Item>(API_ENDPOINTS.items.list, payload);
  }

  update(id: string, payload: ItemPayload): Observable<Item> {
    return this.api.put<Item>(API_ENDPOINTS.items.byId(id), payload);
  }

  /**
   * Sets the cashier price only (`null` = back to the sale price); the app
   * price never changes. Returns the updated item. Silent — the editor shows
   * the 422 next to its input.
   */
  setPosPrice(id: string, posPrice: number | null): Observable<Item> {
    return this.api.patch<Item>(API_ENDPOINTS.items.posPrice(id), { posPrice }, { context: withSilentErrors() });
  }

  /**
   * Errors are NOT toasted — the caller decides (409 `ITEM_HAS_MOVEMENTS` /
   * `ITEM_HAS_STOCK` offer to deactivate the item instead).
   */
  delete(id: string): Observable<void> {
    return this.api.delete<void>(API_ENDPOINTS.items.byId(id), { context: withSilentErrors() });
  }

  /**
   * Raises / lowers prices in bulk. Silent — the modal shows the 422 message
   * ("اختر سعرًا…", "نسبة غير صفرية", "أكبر من −100%") on its own.
   */
  bulkPrice(payload: BulkPricePayload): Observable<BulkPriceResult> {
    return this.api.post<BulkPriceResult>(API_ENDPOINTS.items.bulkPrice, payload, { context: withSilentErrors() });
  }

  /**
   * The SKU sheet (`.xlsx`): every item with a yellow «الكود الجديد» column to
   * fill in; the «كود السيستم» column identifies each item and must not change.
   */
  skuSheet(): Observable<Blob> {
    return this.api.getBlob(API_ENDPOINTS.items.skuSheet, { context: withSkipLoader() });
  }

  /**
   * Imports an Excel sheet (`dryRun` previews without saving). Reports upload
   * progress, then the server's `ImportReport`. Silent — a rejected file (422
   * `FILE_*`) and an in-report `success:false` are both shown by the caller.
   */
  import(file: File, dryRun: boolean): Observable<UploadEvent<ImportReport>> {
    const body = new FormData();
    body.append('file', file);
    return this.api.upload<ImportReport>(API_ENDPOINTS.items.import, body, {
      params: { dryRun: dryRun ? true : null },
      context: withSilentErrors(),
    });
  }

  /**
   * Uploads the filled SKU sheet. `dryRun` is always sent explicitly (true =
   * preview, nothing saved). Silent — the dialog shows rejections itself.
   * Read raw: the report has its own `success`, so it may arrive unwrapped.
   */
  skuImport(file: File, dryRun: boolean): Observable<UploadEvent<SkuImportReport>> {
    const body = new FormData();
    body.append('file', file);
    return this.api
      .uploadRaw(API_ENDPOINTS.items.skuImport, body, { params: { dryRun }, context: withSilentErrors() })
      .pipe(map((e): UploadEvent<SkuImportReport> => (e.kind === 'done' ? { kind: 'done', value: toSkuImportReport(e.value) } : e)));
  }
}
