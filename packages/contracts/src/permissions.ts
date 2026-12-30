export const PERMISSIONS = [
  'orders.view', 'orders.accept', 'orders.create', 'orders.cancel', 'kitchen.use', 'floor.use',
  'delivery.drive', 'delivery.manage', 'payments.take', 'discounts.apply', 'refunds.apply', 'shifts.use',
  'items.soldout', 'menu.manage', 'tables.manage', 'staff.manage', 'zones.manage', 'inventory.manage',
  'coupons.manage', 'reports.view', 'audit.view', 'settings.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_KEYS = ['OWNER', 'MANAGER', 'CASHIER', 'KITCHEN', 'WAITER', 'DRIVER'] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export const DEFAULT_ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  OWNER: [...PERMISSIONS],
  MANAGER: PERMISSIONS.filter((p) => p !== 'settings.manage'),
  CASHIER: [
    'orders.view', 'orders.accept', 'orders.create', 'orders.cancel', 'floor.use', 'delivery.manage',
    'payments.take', 'shifts.use', 'items.soldout',
  ],
  KITCHEN: ['orders.view', 'kitchen.use', 'items.soldout'],
  WAITER: ['orders.view', 'orders.create', 'floor.use'],
  DRIVER: ['delivery.drive'],
};

export const ROLE_NAMES: Record<RoleKey, { ar: string; en: string }> = {
  OWNER: { ar: 'المالك', en: 'Owner' },
  MANAGER: { ar: 'المدير', en: 'Manager' },
  CASHIER: { ar: 'كاشير', en: 'Cashier' },
  KITCHEN: { ar: 'المطبخ', en: 'Kitchen' },
  WAITER: { ar: 'ويتر', en: 'Waiter' },
  DRIVER: { ar: 'دليفري', en: 'Driver' },
};

/** Screens a user can open, in the order used to pick their landing page. */
export const SCREENS = [
  { path: '/cashier', needs: 'payments.take' },
  { path: '/kitchen', needs: 'kitchen.use' },
  { path: '/waiter', needs: 'floor.use' },
  { path: '/driver', needs: 'delivery.drive' },
  { path: '/admin', needs: 'reports.view' },
] as const satisfies ReadonlyArray<{ path: string; needs: Permission }>;

export function homeScreen(roleKey: string, permissions: readonly string[]): string {
  if (roleKey === 'OWNER' || roleKey === 'MANAGER') return '/admin';
  return SCREENS.find((s) => permissions.includes(s.needs))?.path ?? '/login';
}
