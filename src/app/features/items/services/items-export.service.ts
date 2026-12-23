import { inject, Injectable } from '@angular/core';
import { firstValueFrom, from, map, mergeMap, Observable, toArray } from 'rxjs';
import { PagedResponse } from '../../../core/models/api-response.model';
import { ListQuery } from '../../../core/models/list-query.model';
import { fetchAllPages } from '../../../core/utils/api-list.util';
import { downloadBlob } from '../../../shared/utils/download.util';
import { todayIsoDate } from '../../../shared/utils/date-iso.util';
import { Item } from '../models/item.model';
import { buildItemsWorkbook } from '../utils/items-workbook';
import { ItemGroupsService } from './item-groups.service';
import { ItemsService } from './items.service';

/**
 * Which items to export — always with the directory's current search,
 * filters and sort.
 *  - `page`: the page on screen.
 *  - `all`: every matching item (`ITEMS_EXPORT_MAX_ROWS` at most).
 *  - `range`: pages `from`..`to` at the screen's page size.
 */
export type ItemsExportScope = { kind: 'page' } | { kind: 'all' } | { kind: 'range'; from: number; to: number };

export type ItemsExportPhase = 'loading' | 'building';

export interface ItemsExportResult {
  items: number;
  groups: number;
}

/** Page size used to pull "all pages" (fewer, larger requests). */
const ALL_PAGE_SIZE = 200;
/** Pages fetched in parallel for a page range. */
const PARALLEL_PAGES = 3;
/** Safety cap of an "all" export (the shared fetch-all limit: 50 pages × 200). */
export const ITEMS_EXPORT_MAX_ROWS = 10_000;

/**
 * Exports the items catalogue to Excel (Admin only, like the catalogue):
 * every item field plus the groups sheet, in the layout of `items-workbook.ts`
 * so the file can be edited and uploaded again through the items import.
 */
@Injectable({ providedIn: 'root' })
export class ItemsExportService {
  private readonly items = inject(ItemsService);
  private readonly groups = inject(ItemGroupsService);

  async export(
    query: ListQuery,
    scope: ItemsExportScope,
    onPhase: (phase: ItemsExportPhase) => void = () => {},
  ): Promise<ItemsExportResult> {
    onPhase('loading');
    const [items, groups] = await Promise.all([
      firstValueFrom(this.loadItems(query, scope)),
      firstValueFrom(fetchAllPages((pageIndex, pageSize) => this.groups.list({ ...EMPTY_QUERY, pageIndex, pageSize }), ALL_PAGE_SIZE)),
    ]);

    onPhase('building');
    const blob = await buildItemsWorkbook(items, groups);
    downloadBlob(blob, `${fileName(scope, query)}.xlsx`);
    return { items: items.length, groups: groups.length };
  }

  private loadItems(query: ListQuery, scope: ItemsExportScope): Observable<Item[]> {
    const page = (pageIndex: number, pageSize = query.pageSize): Observable<PagedResponse<Item>> =>
      this.items.list({ ...query, pageIndex, pageSize });

    switch (scope.kind) {
      case 'page':
        return page(query.pageIndex).pipe(map((p) => p.data ?? []));
      case 'all':
        return fetchAllPages((pageIndex, pageSize) => page(pageIndex, pageSize), ALL_PAGE_SIZE);
      case 'range': {
        const first = Math.max(1, Math.min(scope.from, scope.to));
        const last = Math.max(scope.from, scope.to);
        const pages = Array.from({ length: last - first + 1 }, (_, i) => first + i);
        return from(pages).pipe(
          mergeMap((n) => page(n).pipe(map((p) => ({ n, rows: p.data ?? [] }))), PARALLEL_PAGES),
          toArray(),
          // Back in page order (parallel requests finish in any order).
          map((loaded) => loaded.sort((a, b) => a.n - b.n).flatMap((x) => x.rows)),
        );
      }
    }
  }
}

const EMPTY_QUERY: ListQuery = { pageIndex: 1, pageSize: ALL_PAGE_SIZE, search: '', sort: null, filters: {} };

function fileName(scope: ItemsExportScope, query: ListQuery): string {
  const part =
    scope.kind === 'all'
      ? 'كل-الصفحات'
      : scope.kind === 'page'
        ? `صفحة-${query.pageIndex}`
        : `صفحات-${Math.min(scope.from, scope.to)}-${Math.max(scope.from, scope.to)}`;
  return `الأصناف-${part}-${todayIsoDate()}`;
}
