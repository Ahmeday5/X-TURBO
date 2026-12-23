/**
 * Printing for the whole dashboard. Two entry points:
 *
 *  - `printHtml(html)` — prints a standalone HTML document (invoice, order,
 *    receipt, barcode labels…) through a hidden, sandboxed `<iframe>`.
 *  - `printCurrentPage()` — prints the page on screen (statements, vouchers),
 *    styled by the global `@media print` rules in `styles/_print.scss`.
 *
 * Why an iframe and not `window.open()`:
 *  - Popup blockers never apply to it, so printing still works when it starts
 *    after an async load (auto-print after a POS sale, orders printed after
 *    their details load) — `window.open` outside the click was blocked, which
 *    was the main cause of "الطباعة مش شغالة".
 *  - `print()` runs only after the document, its images and the Arabic font
 *    have loaded (capped by a timeout), so nothing prints blank or in a
 *    fallback font.
 *  - The frame is sandboxed without `allow-scripts`: a print document is
 *    static markup, and no stray inline script can run or print twice.
 */

/** Same Arabic font the app loads in `index.html`. */
const ARABIC_FONT_HREF =
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap';

/** Font stack for print documents — Arabic first, then system fonts that have Arabic glyphs. */
export const PRINT_FONT_STACK = '"IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif';

/** Longest wait for images and fonts before printing anyway (slow network / dead link). */
export const PRINT_READY_TIMEOUT_MS = 6000;

const FRAME_ID = 'app-print-frame';

/** Added to every print document's `<head>`: the Arabic font, RTL, exact colours. */
const PRINT_HEAD = `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${ARABIC_FONT_HREF}">
<style>
  html { direction: rtl; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { font-family: ${PRINT_FONT_STACK}; }
</style>`;

export interface PrintOptions {
  /** Max wait for images / fonts. Default `PRINT_READY_TIMEOUT_MS`. */
  readyTimeoutMs?: number;
  /**
   * Continuous roll paper (thermal receipt printers, 58 / 80 mm): the page is
   * this wide and exactly as tall as the content, so the slip prints in one
   * piece. (`@page { size: 80mm auto }` is invalid CSS — browsers ignore it
   * and fall back to A4.)
   */
  rollWidthMm?: number;
}

/** CSS pixels per millimetre (96 dpi). */
const PX_PER_MM = 96 / 25.4;

/** Removes the frame of the previous job (one print frame at a time). */
let disposeActiveFrame: (() => void) | null = null;

/**
 * Prints a complete HTML document (`<!doctype html>…`). Resolves once the
 * print dialog has been opened (or the job was superseded by a newer one).
 * Never needs a user gesture, so it is safe to call after an HTTP response.
 */
export function printHtml(html: string, options: PrintOptions = {}): Promise<void> {
  disposeActiveFrame?.();

  const frame = document.createElement('iframe');
  frame.id = FRAME_ID;
  frame.title = 'print';
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  // Same-origin so we can read the document and call print(); modals for the print dialog; no scripts.
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  // Off-screen but rendered — a `display:none` frame lays out nothing and can print blank.
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';

  // A roll document is laid out at its real width so its height can be measured.
  if (options.rollWidthMm) frame.style.width = `${options.rollWidthMm}mm`;

  const dispose = (): void => {
    frame.remove();
    if (disposeActiveFrame === dispose) disposeActiveFrame = null;
  };
  disposeActiveFrame = dispose;

  return new Promise<void>((resolve) => {
    frame.addEventListener(
      'load',
      async () => {
        const win = frame.contentWindow;
        const doc = frame.contentDocument;
        if (!win || !doc) {
          dispose();
          return resolve();
        }

        await withTimeout(Promise.all([imagesSettled(doc), fontsReady(doc)]), options.readyTimeoutMs ?? PRINT_READY_TIMEOUT_MS);

        // A newer print job replaced this one while it was loading.
        if (!frame.isConnected) return resolve();

        if (options.rollWidthMm) fitRollPage(doc, options.rollWidthMm);

        // Chromium blocks inside print() until the dialog closes; others return at once
        // and fire `afterprint` later — remove the frame only then.
        win.addEventListener('afterprint', dispose, { once: true });
        win.focus();
        win.print();
        resolve();
      },
      { once: true },
    );
    frame.srcdoc = withPrintHead(html);
    document.body.appendChild(frame);
  });
}

/**
 * Prints the current screen once Angular has rendered the print-only parts
 * (set the data first, then call this) and the fonts are ready. The app
 * chrome is hidden and the theme forced to light by the global print styles
 * and `ThemeService`.
 */
export async function printCurrentPage(): Promise<void> {
  await nextFrame();
  await nextFrame();
  await withTimeout(fontsReady(document), PRINT_READY_TIMEOUT_MS);
  window.print();
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

// ─────────────────────────────── internals ───────────────────────────────

function withPrintHead(html: string): string {
  const head = /<head[^>]*>/i.exec(html);
  if (head) return html.replace(head[0], `${head[0]}\n${PRINT_HEAD}`);
  // A fragment: wrap it in a full RTL document.
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">${PRINT_HEAD}</head><body>${html}</body></html>`;
}

/** Sizes the page to the roll width × the content height (plus a small tear-off margin). */
function fitRollPage(doc: Document, widthMm: number): void {
  const heightMm = Math.ceil(doc.documentElement.scrollHeight / PX_PER_MM) + 4;
  const style = doc.createElement('style');
  style.textContent = `@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }`;
  doc.head.appendChild(style);
}

/** Every `<img>` loaded or failed; a broken image is hidden rather than printed as an icon. */
function imagesSettled(doc: Document): Promise<void> {
  const settle = (img: HTMLImageElement) =>
    new Promise<void>((done) => {
      const hideIfBroken = () => {
        if (!img.naturalWidth) img.style.visibility = 'hidden';
        done();
      };
      if (img.complete) return hideIfBroken();
      img.addEventListener('load', () => done(), { once: true });
      img.addEventListener('error', hideIfBroken, { once: true });
    });
  return Promise.all(Array.from(doc.images, settle)).then(() => undefined);
}

/** Resolves when the document's web fonts finished loading. Forces a layout first so used fonts are requested. */
function fontsReady(doc: Document): Promise<void> {
  void doc.body?.offsetHeight;
  return doc.fonts?.ready.then(() => undefined) ?? Promise.resolve();
}

function withTimeout(task: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    task.then(
      () => {
        clearTimeout(timer);
        resolve();
      },
      () => {
        clearTimeout(timer);
        resolve();
      },
    );
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
