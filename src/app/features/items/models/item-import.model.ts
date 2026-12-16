/** Wire contract of the items Excel import (`POST items/import`). */

/**
 * Always returned with HTTP 200. `success:false` means the whole file was
 * rejected (reasons in `errors`) and nothing was written; `dryRun` echoes the
 * request so the UI knows whether anything was actually saved.
 */
export interface ImportReport {
  success: boolean;
  dryRun: boolean;
  /** Blocking problems — when non-empty, nothing was imported. */
  errors: string[];
  /** Non-blocking notes (e.g. rows skipped as duplicates). */
  warnings: string[];
  totalItems: number;
  newItems: number;
  skippedItems: number;
  newGroups: number;
  newWarehouses: number;
  openingStockDocuments: number;
}

/** Business-rule codes the import answers with (422). */
export const IMPORT_ERROR_CODES = {
  /** No file part in the request. */
  fileRequired: 'FILE_REQUIRED',
  /** Not an `.xlsx` file. */
  fileInvalid: 'FILE_INVALID',
  /** The file could not be opened / parsed. */
  fileUnreadable: 'FILE_UNREADABLE',
} as const;

/** The only accepted upload type. */
export const IMPORT_ACCEPT = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
