import { ChangeDetectionStrategy, Component, computed, effect, input, signal, untracked, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ListQuery } from '../../../../core/models/list-query.model';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { createListResource } from '../../../../shared/list/list-resource';
import { ActivityTimelineComponent } from '../../../audit-logs/components/activity-timeline/activity-timeline.component';
import { AuditLogsService } from '../../../audit-logs/services/audit-logs.service';

const PAGE_SIZES = [20, 50, 100] as const;

/**
 * «سجل الحركات» of one customer / supplier: when the account was created,
 * every edit, its deletion, and every invoice, voucher and payment recorded
 * for it — newest first, paged on the server. The server records from the day
 * auditing was enabled, so an older account can have an empty log while its
 * statement holds years of movements — the empty state points there.
 */
@Component({
  selector: 'app-party-activity',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ActivityTimelineComponent, PaginationComponent, IconComponent, RouterLink],
  template: `
    <section class="panel pa">
      <header class="panel__head">
        <div>
          <h2 class="panel__title">سجل الحركات</h2>
          <p class="panel__sub">كل ما تم على هذا الحساب: الإضافة والتعديلات والحذف، والفواتير والسندات والمدفوعات — الأحدث أولًا</p>
        </div>
        <button type="button" class="refresh-btn" [class.is-spinning]="list.loading()" [disabled]="list.loading()"
          title="تحديث" aria-label="تحديث سجل الحركات" (click)="list.reload()">
          <app-icon name="refresh" [size]="16" />
        </button>
      </header>

      <!-- The log only holds what happened since the server started recording it; older movements live in the statement. -->
      <app-activity-timeline [entries]="list.items()" [initialLoading]="list.initialLoading()" [loading]="list.loading()"
        [error]="list.error()" emptyTitle="لا توجد حركات مسجّلة على هذا الحساب"
        emptyText="السجل يبدأ من تاريخ تفعيله، فأي تعديل أو فاتورة أو سند أو دفعة من الآن ستظهر هنا. الحركات الأقدم (الفواتير والسندات السابقة) موجودة في كشف الحساب."
        (retry)="list.reload()">
        <a empty-actions class="ui-btn ui-btn--ghost ui-btn--sm" routerLink="/customers/statement" [queryParams]="{ partyId: partyId() }">
          <app-icon name="file-lines" [size]="14" /> فتح كشف الحساب
        </a>
      </app-activity-timeline>

      @if (list.count() > pageSize()) {
      <app-pagination class="pa__pager" [pageIndex]="pageIndex()" [pageSize]="pageSize()" [count]="list.count()"
        [totalPages]="list.totalPages()" [pageSizeOptions]="pageSizes" [disabled]="list.loading()"
        (pageChange)="pageIndex.set($event)" (pageSizeChange)="setPageSize($event)" />
      }
    </section>
  `,
  styles: [
    `
      :host { display: block; }
      .pa { height: auto; }
      .pa__pager { display: block; margin-top: 14px; }
    `,
  ],
})
export class PartyActivityComponent {
  private readonly audit = inject(AuditLogsService);

  readonly partyId = input.required<string>();

  protected readonly pageSizes = PAGE_SIZES;
  protected readonly pageIndex = signal(1);
  protected readonly pageSize = signal<number>(PAGE_SIZES[0]);

  private readonly query = computed<ListQuery>(() => ({
    pageIndex: this.pageIndex(),
    pageSize: this.pageSize(),
    search: '',
    sort: null,
    filters: { partyId: this.partyId() },
  }));

  protected readonly list = createListResource(this.query, (q) =>
    this.audit.partyActivity(q.filters['partyId'], q.pageIndex, q.pageSize),
  );

  constructor() {
    // Another account opened in the same page: back to its first page.
    effect(() => {
      this.partyId();
      untracked(() => this.pageIndex.set(1));
    });
  }

  protected setPageSize(size: number): void {
    this.pageSize.set(size);
    this.pageIndex.set(1);
  }
}
