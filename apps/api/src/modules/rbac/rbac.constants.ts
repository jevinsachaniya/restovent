export const RoleName = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  RESTAURANT_MANAGER: 'RESTAURANT_MANAGER',
  KITCHEN_STAFF: 'KITCHEN_STAFF',
} as const;

export type RoleNameType = (typeof RoleName)[keyof typeof RoleName];

export const PermissionCode = {
  // Super Admin
  PLATFORM_RESTAURANTS_MANAGE: 'platform:restaurants:manage',
  PLATFORM_USERS_MANAGE: 'platform:users:manage',
  PLATFORM_SUBSCRIPTIONS_MANAGE: 'platform:subscriptions:manage',
  PLATFORM_PAYMENTS_READ: 'platform:payments:read',
  PLATFORM_SUPPORT_MANAGE: 'platform:support:manage',
  PLATFORM_AUDIT_READ: 'platform:audit:read',
  PLATFORM_SETTINGS_MANAGE: 'platform:settings:manage',

  // Restaurant Manager
  RESTAURANT_READ: 'restaurant:read',
  RESTAURANT_UPDATE: 'restaurant:update',
  MENU_MANAGE: 'menu:manage',
  TABLES_MANAGE: 'tables:manage',
  ORDERS_MANAGE: 'orders:manage',
  KITCHEN_MONITOR: 'kitchen:monitor',
  BILLING_MANAGE: 'billing:manage',
  REPORTS_READ: 'reports:read',
  SUBSCRIPTION_READ: 'subscription:read',

  // Kitchen Staff
  KITCHEN_ACCESS: 'kitchen:access',
  KITCHEN_ORDERS_READ: 'kitchen:orders:read',
  KITCHEN_ORDERS_UPDATE: 'kitchen:orders:update',
  KITCHEN_ITEMS_REPORT: 'kitchen:items:report',
} as const;

export type PermissionCodeType =
  (typeof PermissionCode)[keyof typeof PermissionCode];

export const ROLE_PERMISSIONS_MAP: Record<RoleNameType, PermissionCodeType[]> =
  {
    [RoleName.SUPER_ADMIN]: [
      PermissionCode.PLATFORM_RESTAURANTS_MANAGE,
      PermissionCode.PLATFORM_USERS_MANAGE,
      PermissionCode.PLATFORM_SUBSCRIPTIONS_MANAGE,
      PermissionCode.PLATFORM_PAYMENTS_READ,
      PermissionCode.PLATFORM_SUPPORT_MANAGE,
      PermissionCode.PLATFORM_AUDIT_READ,
      PermissionCode.PLATFORM_SETTINGS_MANAGE,
    ],
    [RoleName.RESTAURANT_MANAGER]: [
      PermissionCode.RESTAURANT_READ,
      PermissionCode.RESTAURANT_UPDATE,
      PermissionCode.MENU_MANAGE,
      PermissionCode.TABLES_MANAGE,
      PermissionCode.ORDERS_MANAGE,
      PermissionCode.KITCHEN_MONITOR,
      PermissionCode.BILLING_MANAGE,
      PermissionCode.REPORTS_READ,
      PermissionCode.SUBSCRIPTION_READ,
      PermissionCode.KITCHEN_ORDERS_READ,
    ],
    [RoleName.KITCHEN_STAFF]: [
      PermissionCode.KITCHEN_ACCESS,
      PermissionCode.KITCHEN_ORDERS_READ,
      PermissionCode.KITCHEN_ORDERS_UPDATE,
      PermissionCode.KITCHEN_ITEMS_REPORT,
    ],
  };
