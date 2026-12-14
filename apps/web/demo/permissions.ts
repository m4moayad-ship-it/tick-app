import type { Role } from './types';

/**
 * الصلاحيات الدقيقة منفصلة عن الأدوار (البرومبت §4). نفس القائمة تُبنى منها جداول
 * permissions و role_permissions في المرحلة 3، وتُفحص في كل واجهة وزر.
 */
export const PERMISSIONS = [
  'task.view',
  'task.execute',
  'task.approve',
  'task.cancel',
  'task.create',
  'readiness.override',
  'template.manage',
  'schedule.manage',
  'inventory.view',
  'inventory.issue',
  'inventory.manage',
  'people.manage',
  'people.approve',
  'people.invite',
  'people.roles',
  'people.suspend',
  'people.remove',
  'attendance.view',
  'reports.view',
  'audit.view',
  'settings.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLES: Role[] = [
  'owner',
  'branch_manager',
  'supervisor',
  'worker',
  'warehouse_keeper',
  'auditor',
];

const all = new Set<Permission>(PERMISSIONS);

export const DEFAULT_MATRIX: Record<Role, Set<Permission>> = {
  owner: all,
  // المستخدمون والأدوار والصلاحيات للمالك فقط (البرومبت §4)
  branch_manager: new Set(PERMISSIONS.filter((p) => p !== 'people.manage')),
  supervisor: new Set<Permission>([
    'task.view',
    'task.execute',
    'task.approve',
    'task.cancel',
    'readiness.override',
    'inventory.view',
    'attendance.view',
    'reports.view',
    'people.approve',
    // يدعو ويوقف في موقعه أو فريقه فقط
    'people.invite',
    'people.suspend',
  ]),
  worker: new Set<Permission>(['task.view', 'task.execute']),
  warehouse_keeper: new Set<Permission>([
    'task.view',
    'inventory.view',
    'inventory.issue',
    'inventory.manage',
  ]),
  auditor: new Set<Permission>([
    'task.view',
    'inventory.view',
    'attendance.view',
    'reports.view',
    'audit.view',
  ]),
};
