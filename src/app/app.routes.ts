import { Route, Routes } from '@angular/router';
import { authGuard } from './core/auth/guards/auth.guard';
import { guestGuard } from './core/auth/guards/guest.guard';
import { accessGuard } from './core/auth/guards/access.guard';
import { NAV_LEAVES } from './core/constants/nav.constants';
import { NavLeaf } from './core/models/nav.model';
import { LoadComponent, PageRegistry } from './core/models/page-registry.model';
import { ACCOUNTS_PAGES } from './features/accounts/accounts.pages';
import { ADMIN_PAGES } from './features/admin/admin.pages';
import { APP_CUSTOMERS_PAGES } from './features/app-customers/app-customers.pages';
import { AUDIT_LOGS_PAGES } from './features/audit-logs/audit-logs.pages';
import { CARS_PAGES } from './features/cars/cars.pages';
import { DELIVERY_ZONES_PAGES } from './features/delivery-zones/delivery-zones.pages';
import { DRIVERS_PAGES } from './features/drivers/drivers.pages';
import { DOCUMENTS_PAGES } from './features/documents/documents.pages';
import { NOTIFICATIONS_PAGES } from './features/notifications/notifications.pages';
import { PART_REQUESTS_PAGES } from './features/part-requests/part-requests.pages';
import { PARTIES_PAGES } from './features/parties/parties.pages';
import { PAYMENTS_PAGES } from './features/payments/payments.pages';
import { POS_PAGES } from './features/pos/pos.pages';
import { VOUCHERS_PAGES } from './features/vouchers/vouchers.pages';
import { WAREHOUSES_PAGES } from './features/warehouses/warehouses.pages';
import { environment } from '../environments/environment';

/** Browser-tab title: "<page> · X-TURBO". */
const pageTitle = (page: string): string => `${page} · ${environment.appName}`;

/**
 * Nav pages with a real screen. Every other nav page gets the shared module
 * page. Features register their screens in their own `<feature>.pages.ts`.
 */
const BUILT_PAGES: PageRegistry = {
  '/orders': () => import('./features/orders/pages/orders/orders.page').then((m) => m.OrdersPage),
  '/reports': () => import('./features/reports/pages/reports/reports.page').then((m) => m.ReportsPage),
  '/items/define': () => import('./features/items/pages/item-form/item-form.page').then((m) => m.ItemFormPage),
  '/items/barcode-labels': () =>
    import('./features/items/pages/barcode-labels/barcode-labels.page').then((m) => m.BarcodeLabelsPage),
  '/items/groups':() => import('./features/items/pages/item-groups/item-groups.page').then((m) => m.ItemGroupsPage),
  '/items/directory': () =>
    import('./features/items/pages/items-directory/items-directory.page').then((m) => m.ItemsDirectoryPage),
  '/items/find': () => import('./features/items/pages/item-finder/item-finder.page').then((m) => m.ItemFinderPage),
  ...WAREHOUSES_PAGES,
  ...DOCUMENTS_PAGES,
  ...POS_PAGES,
  ...PARTIES_PAGES,
  ...PAYMENTS_PAGES,
  ...VOUCHERS_PAGES,
  ...ACCOUNTS_PAGES,
  ...ADMIN_PAGES,
  ...CARS_PAGES,
  ...DELIVERY_ZONES_PAGES,
  ...DRIVERS_PAGES,
  ...PART_REQUESTS_PAGES,
  ...NOTIFICATIONS_PAGES,
  ...APP_CUSTOMERS_PAGES,
  ...AUDIT_LOGS_PAGES,
};

const modulePage: LoadComponent = () =>
  import('./features/module-page/module-page.component').then((m) => m.ModulePageComponent);

/** Same OR-gate the sidebar applies, so a hidden page is also unreachable by URL. */
const gateFor = (leaf: NavLeaf): Route['canActivate'] =>
  leaf.permissions?.length || leaf.roles?.length
    ? [accessGuard({ anyPermission: leaf.permissions, anyRole: leaf.roles })]
    : [];

/**
 * One routed, guarded page per nav entry, derived from NAV_SECTIONS so the
 * sidebar and the router can never drift.
 */
const moduleRoutes: Route[] = NAV_LEAVES.filter((leaf) => leaf.route !== '/dashboard').map((leaf) => ({
  path: leaf.route.replace(/^\//, ''),
  title: pageTitle(leaf.label),
  canActivate: gateFor(leaf),
  data: { navId: leaf.id },
  loadComponent: BUILT_PAGES[leaf.route] ?? modulePage,
}));

export const routes: Routes = [
  // Auth area — only reachable when NOT signed in
  {
    path: 'auth',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./layout/auth-layout/auth-layout.component').then((m) => m.AuthLayoutComponent),
    children: [
      {
        path: 'login',
        title: pageTitle('تسجيل الدخول'),
        loadComponent: () =>
          import('./features/auth/pages/login/login.component').then((m) => m.LoginComponent),
      },
      { path: '**', redirectTo: 'login' },
    ],
  },

  // Authenticated app shell
  {
    path: '',
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    loadComponent: () =>
      import('./layout/main-layout/main-layout.component').then((m) => m.MainLayoutComponent),
    children: [
      {
        path: 'dashboard',
        title: pageTitle('لوحة التحكم'),
        // Landing page — not permission-gated: every fallback redirect points here.
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      ...moduleRoutes,
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },

  { path: '**', redirectTo: '/dashboard' },
];
