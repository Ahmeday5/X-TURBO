import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { map, of, Subject, switchMap, timer } from 'rxjs';
import { IconComponent } from '../../../../shared/components/icon/icon.component';
import { PageHeaderComponent } from '../../../../shared/components/page-header/page-header.component';
import { ProductThumbComponent } from '../../../../shared/components/product-thumb/product-thumb.component';
import { StatusPillComponent } from '../../../../shared/components/status-pill/status-pill.component';
import { createQueryResource } from '../../../../shared/list/query-resource';
import { StatusView } from '../../../../shared/models/status-tone.model';
import { formatInteger, formatMoney } from '../../../../shared/utils/format.util';
import { ITEM_FINDER_MIN_LENGTH, ITEM_FINDER_TYPING_DEBOUNCE_MS } from '../../models/item-finder.model';
import { STOCK_LEVEL_LABEL, StockLevel } from '../../models/item.model';
import { ItemFinderService } from '../../services/item-finder.service';

const LEVEL_VIEW: Record<StockLevel, StatusView> = {
  ok: { label: STOCK_LEVEL_LABEL.ok, tone: 'good', color: 'var(--gr)' },
  low: { label: STOCK_LEVEL_LABEL.low, tone: 'warning', color: 'var(--am)' },
  out: { label: STOCK_LEVEL_LABEL.out, tone: 'danger', color: 'var(--re)' },
};

/**
 * «بحث عن صنف» — for every staff member (the full catalogue is Admin only).
 * One search box, one result: an exact code / barcode / SKU opens the item at
 * once; a name opens it only when it matches a single item, otherwise the
 * page asks for a more precise name — it never lists items.
 *
 * Searches as you type, once typing pauses (`ITEM_FINDER_TYPING_DEBOUNCE_MS`,
 * so a slow typist isn't interrupted mid-word). Enter — what a barcode scanner
 * sends after the code — searches at once and cancels the pending one; the box
 * is then re-selected so the next scan replaces it. The term lives in the URL
 * (`?q=`), so a refresh or a shared link repeats it.
 */
@Component({
  selector: 'app-item-finder-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PageHeaderComponent, ProductThumbComponent, StatusPillComponent],
  templateUrl: './item-finder.page.html',
  styleUrl: './item-finder.page.scss',
})
export class ItemFinderPage {
  private readonly finder = inject(ItemFinderService);
  private readonly router = inject(Router);

  readonly navId = input.required<string>();
  /** Bound from `?q=`. */
  readonly q = input<string>();

  private readonly searchBox = viewChild.required<ElementRef<HTMLInputElement>>('searchBox');

  protected readonly minLength = ITEM_FINDER_MIN_LENGTH;
  protected readonly money = formatMoney;
  protected readonly integer = formatInteger;
  protected readonly inactiveView: StatusView = { label: 'موقوف', tone: 'neutral', color: 'var(--txt3)' };
  protected readonly levelView = (level: StockLevel): StatusView => LEVEL_VIEW[level] ?? LEVEL_VIEW.ok;

  protected readonly term = computed(() => (this.q() ?? '').trim());

  protected readonly result = createQueryResource(this.term, (term) => this.finder.find(term), {
    enabled: (term) => term.length >= ITEM_FINDER_MIN_LENGTH,
    errorMessage: 'تعذّر البحث عن الصنف — أعد المحاولة',
  });

  /** What to show under the box. */
  protected readonly view = computed<'idle' | 'loading' | 'error' | 'none' | 'many' | 'found'>(() => {
    if (this.term().length < ITEM_FINDER_MIN_LENGTH) return 'idle';
    if (this.result.loading()) return 'loading';
    if (this.result.error()) return 'error';
    const r = this.result.value();
    if (!r || r.matches === 0) return 'none';
    return r.item ? 'found' : 'many';
  });

  protected readonly item = computed(() => (this.view() === 'found' ? this.result.value()!.item : null));
  protected readonly hasDiscount = computed(() => {
    const i = this.item();
    return !!i && i.effectivePosPrice < i.salePrice;
  });

  /**
   * Every keystroke (debounced) and every Enter (immediate). `switchMap` drops
   * the pending debounced search as soon as a newer input arrives — so Enter
   * right after a scan searches once, not twice.
   */
  private readonly input$ = new Subject<{ raw: string; immediate: boolean }>();

  constructor() {
    afterNextRender(() => this.focusBox());

    this.input$
      .pipe(
        switchMap((input) =>
          input.immediate ? of(input) : timer(ITEM_FINDER_TYPING_DEBOUNCE_MS).pipe(map(() => input)),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ raw, immediate }) => this.apply(raw, immediate));
  }

  /** Typing: search after the pause. */
  protected onType(raw: string): void {
    this.input$.next({ raw, immediate: false });
  }

  /** Enter / the search button: search now. */
  protected search(raw: string): void {
    this.input$.next({ raw, immediate: true });
  }

  protected clear(): void {
    const box = this.searchBox().nativeElement;
    box.value = '';
    this.input$.next({ raw: '', immediate: true });
  }

  private apply(raw: string, immediate: boolean): void {
    const term = raw.trim();
    if (term.length < ITEM_FINDER_MIN_LENGTH) {
      // Too short (or emptied): back to the hint instead of a result for older text.
      if (this.term()) this.setTerm(null);
      if (immediate) this.searchBox().nativeElement.focus();
      return;
    }
    if (term === this.term()) {
      // Enter on the same term re-runs it (e.g. to refresh stock); a typing pause doesn't.
      if (immediate) this.result.reload();
    } else {
      this.setTerm(term);
    }
    // Select only after Enter: while typing, a selection would be overwritten by the next key.
    if (immediate) this.focusBox();
  }

  private setTerm(term: string | null): void {
    this.router.navigate([], { queryParams: { q: term }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  /** Focus and select, so the next typed / scanned code replaces the previous one. */
  private focusBox(): void {
    const box = this.searchBox().nativeElement;
    box.focus();
    box.select();
  }
}
