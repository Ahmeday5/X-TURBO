import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { IconComponent, IconName } from '../../../../shared/components/icon/icon.component';
import { StatusPillComponent } from '../../../../shared/components/status-pill/status-pill.component';
import { addDaysIso, todayIsoDate } from '../../../../shared/utils/date-iso.util';
import { formatDateTime, formatFullDate, formatTime } from '../../../../shared/utils/format.util';
import {
  AuditLogEntry,
  auditEntityLabel,
  auditEntryText,
  auditOperationView,
  formatAuditPayload,
} from '../../models/audit-log.model';

const OPERATION_ICON: Readonly<Record<string, IconName>> = {
  create: 'plus',
  update: 'edit',
  delete: 'trash',
};

interface TimelineRow {
  entry: AuditLogEntry;
  text: string;
  time: string;
  dateTime: string;
  view: ReturnType<typeof auditOperationView>;
  icon: IconName;
  entity: string;
  payload: string | null;
}

interface TimelineDay {
  key: string;
  label: string;
  rows: TimelineRow[];
}

/**
 * Audit trail as a vertical timeline grouped by day (Cairo time): a coloured
 * operation badge (إضافة / تعديل / حذف / أخرى), the summary line (or the raw
 * action for older entries), who did it and when, and the sent data on demand.
 * Presentational — the parent loads and pages the entries. Content marked
 * `empty-actions` is shown under the empty state (e.g. a link elsewhere).
 */
@Component({
  selector: 'app-activity-timeline',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, StatusPillComponent],
  templateUrl: './activity-timeline.component.html',
  styleUrl: './activity-timeline.component.scss',
})
export class ActivityTimelineComponent {
  readonly entries = input.required<readonly AuditLogEntry[]>();
  /** First load: skeleton rows instead of the list. */
  readonly initialLoading = input(false);
  /** A refetch in flight: dims the current rows. */
  readonly loading = input(false);
  readonly error = input<string | null>(null);
  /** Show which area (customers, invoices…) each entry belongs to — for the system-wide log. */
  readonly showEntity = input(false);
  readonly emptyTitle = input('لا توجد حركات');
  readonly emptyText = input('أي إضافة أو تعديل أو حذف سيظهر هنا.');

  readonly retry = output<void>();

  protected readonly skeletons = [0, 1, 2, 3, 4];

  protected readonly days = computed<TimelineDay[]>(() => {
    const today = todayIsoDate();
    const yesterday = addDaysIso(today, -1);
    const days: TimelineDay[] = [];
    for (const entry of this.entries()) {
      const key = todayIsoDate(new Date(entry.at));
      let day = days[days.length - 1];
      if (day?.key !== key) {
        day = { key, label: key === today ? 'اليوم' : key === yesterday ? 'أمس' : formatFullDate(key), rows: [] };
        days.push(day);
      }
      const view = auditOperationView(entry.operation);
      day.rows.push({
        entry,
        text: auditEntryText(entry),
        time: formatTime(entry.at),
        dateTime: formatDateTime(entry.at),
        view,
        icon: OPERATION_ICON[entry.operation] ?? 'clock',
        entity: auditEntityLabel(entry.entity),
        payload: formatAuditPayload(entry.payload),
      });
    }
    return days;
  });
}
