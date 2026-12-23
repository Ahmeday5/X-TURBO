import { inject, Injectable } from '@angular/core';
import { from, map, mergeMap, toArray } from 'rxjs';
import { ToastService } from '../../../core/services/toast.service';
import { formatInteger } from '../../../shared/utils/format.util';
import { printHtml } from '../../../shared/utils/print.util';
import { Order } from '../models/order.model';
import { ordersPrintHtml } from '../utils/print-order';
import { OrdersService } from './orders.service';

/** Orders per print job — each needs its own details request. */
export const MAX_ORDERS_PER_PRINT = 50;
const PARALLEL_REQUESTS = 4;

@Injectable({ providedIn: 'root' })
export class OrderPrintService {
  private readonly orders = inject(OrdersService);
  private readonly toast = inject(ToastService);

  /** An order already loaded with its lines (the details drawer). */
  print(order: Order): void {
    void printHtml(ordersPrintHtml([order]));
  }

  /**
   * Loads each order's details (lines, driver), then prints them in the given
   * order, one page each. The print engine needs no click, so printing after
   * the requests finish is never blocked.
   */
  printByIds(ids: readonly string[]): void {
    if (!ids.length) return;
    if (ids.length > MAX_ORDERS_PER_PRINT) {
      this.toast.warning(`يمكن طباعة ${formatInteger(MAX_ORDERS_PER_PRINT)} طلب كحد أقصى في المرة الواحدة — صغّر حجم الصفحة أو ضيّق الفلاتر`);
      return;
    }
    if (ids.length > 1) this.toast.info(`جارٍ تجهيز ${formatInteger(ids.length)} طلب للطباعة…`);
    from(ids)
      .pipe(
        mergeMap((id, index) => this.orders.get(id).pipe(map((o) => ({ index, o }))), PARALLEL_REQUESTS),
        toArray(),
      )
      // A failed request is already reported by the error interceptor.
      .subscribe((loaded) => void printHtml(ordersPrintHtml(loaded.sort((a, b) => a.index - b.index).map((x) => x.o))));
  }
}
