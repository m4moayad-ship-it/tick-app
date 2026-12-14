/**
 * إدارة الفريق والصلاحيات. مرآة قواعد supabase/migrations/20261126100000_team_management.sql:
 * القاعدة هي الحَكَم (team_check، keep_an_owner)، وهذه للواجهة والاختبار.
 */

/** صلاحيات الفريق التي تعمل في نطاق (الموقع، والقسم إن كان للفاعل قسم). */
export const TEAM_PERMISSIONS = [
  'people.invite',
  'people.roles',
  'people.suspend',
  'people.remove',
] as const;
export type TeamPermission = (typeof TEAM_PERMISSIONS)[number];

export type MemberState = 'active' | 'suspended' | 'removed';

/** حالة العضوية: الموقوف يعود بضغطة، والمطرود (أو القديم غير الفعّال) يعود بدعوة جديدة فقط. */
export function memberState(m: {
  active: boolean;
  suspended_at?: string | null;
  removed_at?: string | null;
}): MemberState {
  if (m.active) return 'active';
  return m.suspended_at && !m.removed_at ? 'suspended' : 'removed';
}

export interface TeamMembership {
  id: string;
  user_id: string;
  site_id: string;
  department_id: string | null;
  role_id: string;
  active: boolean;
}

export interface TeamRole {
  id: string;
  key: string;
  permissions: readonly string[];
}

export interface TeamActor {
  user_id: string;
  /** عضويات الفاعل في الشركة النشطة */
  memberships: readonly TeamMembership[];
  /** زيارة مسؤول المنصة: صلاحيات كاملة، وكل فعلها مسجّل */
  platformVisit?: boolean;
}

export type TeamDenial = 'self' | 'no_permission' | 'out_of_scope' | 'above_you';

type Roles = ReadonlyMap<string, TeamRole>;

const perms = (roles: Roles, roleId: string) => roles.get(roleId)?.permissions ?? [];

/** كل صلاحيات الفاعل في الشركة (اتحاد عضوياته الفعّالة) — app.member_can */
export function actorPermissions(actor: TeamActor, roles: Roles): Set<string> {
  return new Set(
    actor.memberships.filter((m) => m.active).flatMap((m) => [...perms(roles, m.role_id)]),
  );
}

export function isOwnerMember(actor: TeamActor, roles: Roles): boolean {
  return (
    !!actor.platformVisit ||
    actor.memberships.some((m) => m.active && roles.get(m.role_id)?.key === 'owner')
  );
}

/** app.people_can: إدارة الموظفين = كل الشركة؛ وإلا نفس الموقع، ونفس القسم إن كان للفاعل قسم. */
export function peopleCan(
  actor: TeamActor,
  roles: Roles,
  perm: string,
  target: { site_id: string; department_id: string | null },
): boolean {
  if (actor.platformVisit) return true;
  const mine = actorPermissions(actor, roles);
  if (mine.has('people.manage') && mine.has(perm)) return true;
  return actor.memberships.some(
    (m) =>
      m.active &&
      perms(roles, m.role_id).includes(perm) &&
      m.site_id === target.site_id &&
      (m.department_id === null || m.department_id === target.department_id),
  );
}

/**
 * app.role_within_mine: لا يمنح أحد ما لا يملك، ولا يمس من هو أعلى منه. في موقع محدد تُحسب صلاحياته
 * في ذلك الموقع فقط، إلا من يدير الموظفين فصلاحياته في الشركة كلها.
 */
export function roleWithinMine(
  actor: TeamActor,
  roles: Roles,
  roleId: string,
  siteId?: string,
): boolean {
  if (actor.platformVisit) return true;
  const mine = actorPermissions(actor, roles);
  const here =
    siteId === undefined || mine.has('people.manage')
      ? mine
      : new Set(
          actor.memberships
            .filter((m) => m.active && m.site_id === siteId)
            .flatMap((m) => [...perms(roles, m.role_id)]),
        );
  return perms(roles, roleId).every((p) => here.has(p));
}

/** app.role_assignable: الملكية من المالك فقط، وغيرها إن كانت كل صلاحياته عند الفاعل. */
export function roleAssignable(
  actor: TeamActor,
  roles: Roles,
  roleId: string,
  siteId?: string,
): boolean {
  const role = roles.get(roleId);
  if (!role) return false;
  return role.key === 'owner'
    ? isOwnerMember(actor, roles)
    : roleWithinMine(actor, roles, roleId, siteId);
}

/** app.team_check: سبب المنع أو null. نفس الترتيب في القاعدة. */
export function teamCheck(
  actor: TeamActor,
  roles: Roles,
  target: TeamMembership,
  perm: TeamPermission,
): TeamDenial | null {
  if (target.user_id === actor.user_id) return 'self';
  if (!actor.platformVisit && !actorPermissions(actor, roles).has(perm)) return 'no_permission';
  if (!peopleCan(actor, roles, perm, target)) return 'out_of_scope';
  if (roles.get(target.role_id)?.key === 'owner' && !isOwnerMember(actor, roles))
    return 'above_you';
  if (!roleWithinMine(actor, roles, target.role_id, target.site_id)) return 'above_you';
  return null;
}

/** app.keep_an_owner: يبقى للشركة مالك فعّال بعد استثناء هذه العضوية؟ */
export function otherOwnerExists(
  memberships: readonly TeamMembership[],
  roles: Roles,
  exceptId: string,
): boolean {
  return memberships.some(
    (m) => m.id !== exceptId && m.active && roles.get(m.role_id)?.key === 'owner',
  );
}

export function isLastOwner(
  memberships: readonly TeamMembership[],
  roles: Roles,
  target: TeamMembership,
): boolean {
  return (
    target.active &&
    roles.get(target.role_id)?.key === 'owner' &&
    !otherOwnerExists(memberships, roles, target.id)
  );
}

/** سبب المنع في الواجهة: آخر مالك يتقدم على بقية الأسباب. */
export type TeamBlock = TeamDenial | 'last_owner';
