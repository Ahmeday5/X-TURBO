import { ChangeDetectionStrategy, Component, computed, inject, input, TemplateRef, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { PagedResponse } from '../../../../core/models/api-response.model';
import { ListQuery } from '../../../../core/models/list-query.model';
import { DataTableComponent, TableColumn } from '../../../../shared/components/data-table/data-table.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ListToolbarComponent, SortOption } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { StatusTab, StatusTabsComponent } from '../../../../shared/components/status-tabs/status-tabs.component';
import { RowTemplateDirective } from '../../../../shared/directives/row-template.directive';
import { createListResource } from '../../../../shared/list/list-resource';
import { UrlListState } from '../../../../shared/list/url-list-state';
import { formatDayMonth, formatInteger, formatMoney, formatRelative } from '../../../../shared/utils/format.util';
import { pluralAr } from '../../../../shared/utils/plural.util';
import { DOC_KIND_CONFIG, DocumentSummary } from '../../../documents/models/document.model';
import { LINES_PLURAL } from '../../../documents/utils/document-view';
import { WarehousesService } from '../../services/warehouses.service';
import { ReceiveEditorComponent } from '../../components/receive-editor/receive-editor.component';

const EMPTY_PAGE: PagedResponse<DocumentSummary> = { pageIndex: 1, pageSize: 0, count: 0, totalPages: 0, data: [] };

/**
 * Warehouse keeper's receiving queue: this warehouse's purchase invoices and
 * purchase-returns still waiting to be received (`GET warehouses/:id/
 * purchase-invoices`). Opening a row records what actually arrived (real
 * quantities + arrival date, and a reason per line for returns) through the
 * receive editor; on success the document posts and leaves the queue.
 *
 * Needs only `Warehouses.View` (gated by the nav section) — no `Invoices.View`.
 *
 * URL: list state + `?warehouseId=` (defaults to the default warehouse)
 *      + `?receive=<id>` (the editor).
 */
@Component({
  selector: 'app-warehouse-receiving-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DataTableComponent,
    IconComponent,
    ListToolbarComponent,
    PageHeaderComponent,
    PaginationComponent,
    ReceiveEditorComponent,
    RowTemplateDirective,
    StatusTabsComponent,
  ],
  templateUrl: './warehouse-receiving.page.html',
  styleUrl: './warehouse-receiving.page.scss',
})
export class WarehouseReceivingPage {
  private readonly api = inject(WarehousesService);

  /** Bound from route data. */
  readonly navId = input.required<string>();

  protected readonly state = new UrlListState({
    pageSize: 12,
    // Oldest first: the queue is worked in arrival order.
    defaultSort: { key: 'createdAt', dir: 'asc' },
    filters: ['warehouseId'],
  });

  // ── Warehouse scope ──

  protected readonly warehouses = toSignal(this.api.lookup(), { initialValue: null });

  protected readonly warehouseId = computed<string | null>(() => {
    const fromUrl = this.state.query().filters['warehouseId'];
    if (fromUrl) return fromUrl;
    const list = this.warehouses();
    return (list?.find((w) => w.isDefault) ?? list?.[0])?.id ?? null;
  });

  protected readonly warehouseName = computed(() => this.warehouses()?.find((w) => w.id === this.warehouseId())?.name ?? '');

  protected readonly warehouseTabs = computed<StatusTab[]>(() =>
    (this.warehouses() ?? []).map((w) => ({ value: w.id, label: w.name, color: 'var(--am)', count: null })),
  );

  // ── Queue ──

  private readonly receivingQuery = computed<ListQuery>(
    () => {
      const q = this.state.query();
      return { ...q, filters: { warehouseId: this.warehouseId() ?? '' } };
    },
    { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) },
  );

  protected readonly list = createListResource(this.receivingQuery, (q) => {
    const id = q.filters['warehouseId'];
    return id ? this.api.purchaseInvoicesForReview(id, q) : of(EMPTY_PAGE);
  });

  protected readonly resolving = computed(() => this.warehouses() === null);
  protected readonly noWarehouses = computed(() => this.warehouses()?.length === 0);

  protected readonly sortOptions: SortOption[] = [
    { key: 'createdAt', label: 'الأقدم وصولًا' },
    { key: 'date', label: 'تاريخ الفاتورة' },
    { key: 'total', label: 'القيمة' },
    { key: 'partyName', label: 'المورد' },
    { key: 'number', label: 'الرقم' },
  ];

  // ── Editor ──

  protected readonly receiving = this.state.param('receive');

  // ── Table ──

  private readonly numberCell = viewChild.required<TemplateRef<{ $implicit: DocumentSummary }>>('numberCell');
  private readonly supplierCell = viewChild.required<TemplateRef<{ $implicit: DocumentSummary }>>('supplierCell');
  private readonly qtyCell = viewChild.required<TemplateRef<{ $implicit: DocumentSummary }>>('qtyCell');
  private readonly totalCell = viewChild.required<TemplateRef<{ $implicit: DocumentSummary }>>('totalCell');
  private readonly createdCell = viewChild.required<TemplateRef<{ $implicit: DocumentSummary }>>('createdCell');

  protected readonly columns = computed<TableColumn<DocumentSummary>[]>(() => [
    { key: 'number', label: 'المستند', sortable: true, width: '180px', cellTemplate: this.numberCell() },
    { key: 'partyName', label: 'المورد', sortable: true, cellTemplate: this.supplierCell() },
    { key: 'totalQty', label: 'الأصناف', align: 'center', cellTemplate: this.qtyCell() },
    { key: 'total', label: 'القيمة', sortable: true, align: 'end', cellTemplate: this.totalCell() },
    { key: 'createdAt', label: 'أُنشئ', sortable: true, align: 'center', cellTemplate: this.createdCell() },
  ]);

  protected readonly money = formatMoney;
  protected readonly int = formatInteger;
  protected readonly relative = formatRelative;
  protected readonly day = (iso: string) => formatDayMonth(iso.slice(0, 10));
  protected readonly linesLabel = (n: number) => pluralAr(n, LINES_PLURAL);

  /** Chip for the document kind (purchase invoice vs purchase-return). */
  protected readonly kindOf = (d: DocumentSummary) => ({
    label: DOC_KIND_CONFIG[d.kind].singular,
    isReturn: d.kind === 'purchase-return',
  });

  protected readonly emptyText = computed(() =>
    this.state.query().search
      ? 'لا يوجد مستند مطابق للبحث في طابور الاستلام.'
      : `لا توجد فواتير أو مرتجعات بانتظار الاستلام في «${this.warehouseName()}».`,
  );

  // ── Actions ──

  protected selectWarehouse(id: string | null): void {
    this.state.setParams({ warehouseId: id, receive: null }, true);
  }

  protected open(d: Pick<DocumentSummary, 'id'>): void {
    this.state.setParam('receive', d.id);
  }

  protected closeEditor(): void {
    this.state.setParam('receive', null);
  }

  /** The document was received — refresh the queue (it has left it). */
  protected onReceived(): void {
    this.list.reload();
  }

  protected reload(): void {
    this.list.reload();
  }
}
