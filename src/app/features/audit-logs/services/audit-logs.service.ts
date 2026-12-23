import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_ENDPOINTS } from '../../../core/constants/api-endpoints.const';
import { withSilentErrors, withSkipLoader } from '../../../core/http/http-context.tokens';
import { PagedResponse } from '../../../core/models/api-response.model';
import { ListQuery } from '../../../core/models/list-query.model';
import { ApiService } from '../../../core/services/api.service';
import { AuditLogEntry } from '../models/audit-log.model';

/** Filters of the system-wide audit log (all optional). Dates are `yyyy-MM-dd`. */
export interface AuditLogFilters {
  entity?: string;
  operation?: string;
  userId?: string;
  from?: string;
  to?: string;
}

/** Read-only access to the audit trail. Both lists are paged, newest first (order fixed server-side). */
@Injectable({ providedIn: 'root' })
export class AuditLogsService {
  private readonly api = inject(ApiService);

  /**
   * System-wide log (Admin only). Errors are silent: the page shows them
   * inline (a 403 means the role changed mid-session).
   */
  list(query: ListQuery): Observable<PagedResponse<AuditLogEntry>> {
    const f = query.filters as AuditLogFilters;
    return this.api.get<PagedResponse<AuditLogEntry>>(API_ENDPOINTS.auditLogs.list, {
      params: {
        pageIndex: query.pageIndex,
        pageSize: query.pageSize,
        search: query.search,
        entity: f.entity,
        operation: f.operation,
        userId: f.userId,
        from: f.from,
        to: f.to,
      },
      context: withSilentErrors(withSkipLoader()),
    });
  }

  /** Everything that happened on one customer / supplier account (Customers.View). */
  partyActivity(partyId: string, pageIndex: number, pageSize: number): Observable<PagedResponse<AuditLogEntry>> {
    return this.api.get<PagedResponse<AuditLogEntry>>(API_ENDPOINTS.parties.activity(partyId), {
      params: { pageIndex, pageSize },
      context: withSilentErrors(withSkipLoader()),
    });
  }
}
