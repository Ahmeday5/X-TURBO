import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DateRange, DateRangeComponent } from '../../../../shared/components/date-range/date-range.component';
import { FilterOption, FilterSelectComponent } from '../../../../shared/components/filter-select/filter-select.component';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { ListToolbarComponent } from '../../../../shared/components/list-toolbar/list-toolbar.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { PaginationComponent } from '../../../../shared/components/pagination/pagination.component';
import { createListResource } from '../../../../shared/list/list-resource';
import { createQueryResource } from '../../../../shared/list/query-resource';
import { UrlListState } from '../../../../shared/list/url-list-state';
import { UsersService } from '../../../admin/services/users.service';
import { ActivityTimelineComponent } from '../../components/activity-timeline/activity-timeline.component';
import { AUDIT_ENTITY_OPTIONS, AUDIT_OPERATION_OPTIONS } from '../../models/audit-log.model';
import { AuditLogsService } from '../../services/audit-logs.service';

/** Users offered in the "by user" filter (an admin team is small). */
const USERS_FILTER_LIMIT = 100;

/** One-click views of common questions. */
const PRESETS = [
  { key: 'deleted-parties', label: 'العملاء والموردون المحذوفون', icon: 'trash', filters: { entity: 'parties', operation: 'delete' } },
  { key: 'deletes', label: 'كل عمليات الحذف', icon: 'alert', filters: { entity: null, operation: 'delete' } },
  { key: 'users', label: 'تعديلات المستخدمين', icon: 'shield', filters: { entity: 'users', operation: null } },
] as const;

/**
 * System-wide audit trail (Admin only — the route, the sidebar entry and the
 * API all enforce it). Search the summary / user name, filter by area,
 * operation, user and date range; every filter lives in the URL so a link
 * reproduces the exact view (e.g. deleted customers).
 */
@Component({
  selector: 'app-audit-logs-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ActivityTimelineComponent,
    DateRangeComponent,
    FilterSelectComponent,
    IconComponent,
    ListToolbarComponent,
    PageHeaderComponent,
    PaginationComponent,
  ],
  templateUrl: './audit-logs.page.html',
  styleUrl: './audit-logs.page.scss',
})
export class AuditLogsPage {
  private readonly audit = inject(AuditLogsService);
  private readonly users = inject(UsersService);

  readonly navId = input.required<string>();

  protected readonly state = new UrlListState({ pageSize: 25, filters: ['entity', 'operation', 'userId', 'from', 'to'] });
  protected readonly list = createListResource(this.state.query, (q) => this.audit.list(q));

  private readonly userLookup = createQueryResource(
    signal(true),
    () => this.users.list({ pageIndex: 1, pageSize: USERS_FILTER_LIMIT, search: '', sort: null, filters: {} }),
    { errorMessage: 'تعذّر تحميل المستخدمين' },
  );

  protected readonly entityOptions = AUDIT_ENTITY_OPTIONS;
  protected readonly operationOptions = AUDIT_OPERATION_OPTIONS;
  protected readonly presets = PRESETS;

  protected readonly userOptions = computed<FilterOption[]>(() =>
    (this.userLookup.value()?.data ?? []).map((u) => ({ value: u.id, label: u.name })),
  );

  protected readonly filters = computed(() => this.state.query().filters);

  protected readonly activePreset = computed(() => {
    const f = this.filters();
    return (
      PRESETS.find((p) =>
        Object.entries(p.filters).every(([key, value]) => (f[key] ?? null) === value),
      )?.key ?? null
    );
  });

  protected applyPreset(preset: (typeof PRESETS)[number]): void {
    this.state.setFilters(this.activePreset() === preset.key ? { entity: null, operation: null } : preset.filters);
  }

  protected setRange(range: DateRange): void {
    this.state.setFilters({ from: range.from, to: range.to });
  }
}
