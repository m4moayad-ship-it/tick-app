import { describe, expect, it } from 'vitest';
import {
  isLastOwner,
  memberState,
  peopleCan,
  roleAssignable,
  roleWithinMine,
  teamCheck,
  type TeamActor,
  type TeamMembership,
  type TeamRole,
} from '../src/team.ts';

const role = (id: string, key: string, permissions: string[]): [string, TeamRole] => [
  id,
  { id, key, permissions },
];
const ALL = [
  'task.view',
  'task.execute',
  'people.manage',
  'people.invite',
  'people.roles',
  'people.suspend',
  'people.remove',
  'audit.view',
];
const roles = new Map([
  role('owner', 'owner', ALL),
  role(
    'bm',
    'branch_manager',
    ALL.filter((p) => p !== 'people.manage'),
  ),
  role('sup', 'supervisor', ['task.view', 'task.execute', 'people.invite', 'people.suspend']),
  role('worker', 'worker', ['task.view', 'task.execute']),
  role('auditor', 'auditor', ['task.view', 'audit.view']),
  role(
    'hr',
    'custom_hr',
    ALL.filter((p) => p !== 'audit.view'),
  ),
]);

const mem = (
  id: string,
  role_id: string,
  site_id = 's1',
  department_id: string | null = null,
  active = true,
): TeamMembership => ({ id, user_id: `u-${id}`, site_id, department_id, role_id, active });
const actor = (...memberships: TeamMembership[]): TeamActor => ({
  user_id: memberships[0]!.user_id,
  memberships,
});

describe('memberState (mirror of the memberships state check)', () => {
  it('reads active, suspended and removed', () => {
    expect(memberState({ active: true })).toBe('active');
    expect(memberState({ active: false, suspended_at: '2026-12-01' })).toBe('suspended');
    expect(memberState({ active: false, removed_at: '2026-12-01' })).toBe('removed');
    // عضوية قديمة غير فعّالة بلا تاريخ (حساب محذوف) تُعامل كمطرودة
    expect(memberState({ active: false })).toBe('removed');
  });
});

describe('scope (mirror of app.people_can)', () => {
  const sup = actor(mem('sup', 'sup', 's1'));
  const supTeam = actor(mem('supd', 'sup', 's1', 'd1'));
  it('a supervisor manages their own site only', () => {
    expect(peopleCan(sup, roles, 'people.suspend', mem('w', 'worker', 's1'))).toBe(true);
    expect(peopleCan(sup, roles, 'people.suspend', mem('w', 'worker', 's2'))).toBe(false);
  });
  it('a supervisor in a department manages that team only', () => {
    expect(peopleCan(supTeam, roles, 'people.suspend', mem('w', 'worker', 's1', 'd1'))).toBe(true);
    expect(peopleCan(supTeam, roles, 'people.suspend', mem('w', 'worker', 's1'))).toBe(false);
  });
  it('people management makes the scope company-wide', () => {
    const hr = actor(mem('hr', 'hr', 's1'));
    expect(peopleCan(hr, roles, 'people.suspend', mem('w', 'worker', 's9'))).toBe(true);
  });
  it('a platform visit can act everywhere', () => {
    expect(
      peopleCan(
        { user_id: 'p', memberships: [], platformVisit: true },
        roles,
        'people.remove',
        mem('w', 'worker', 's2'),
      ),
    ).toBe(true);
  });
});

describe('no escalation (mirror of app.role_within_mine / app.role_assignable)', () => {
  const bm = actor(mem('bm', 'bm'));
  const hr = actor(mem('hr', 'hr'));
  it('nobody gives a role with a permission they lack', () => {
    expect(roleWithinMine(hr, roles, 'auditor')).toBe(false);
    expect(roleWithinMine(bm, roles, 'hr')).toBe(false);
    expect(roleWithinMine(bm, roles, 'sup')).toBe(true);
  });
  it('only an owner makes an owner', () => {
    expect(roleAssignable(bm, roles, 'owner')).toBe(false);
    expect(roleAssignable(actor(mem('o', 'owner')), roles, 'owner')).toBe(true);
    expect(roleAssignable(bm, roles, 'missing')).toBe(false);
  });
});

describe('teamCheck (mirror of app.team_check)', () => {
  const sup = actor(mem('sup', 'sup'));
  const bm = actor(mem('bm', 'bm'));
  const owner = actor(mem('o', 'owner'));
  it('checks in the database order', () => {
    expect(teamCheck(sup, roles, sup.memberships[0]!, 'people.suspend')).toBe('self');
    expect(teamCheck(sup, roles, mem('w', 'worker'), 'people.remove')).toBe('no_permission');
    expect(teamCheck(sup, roles, mem('w', 'worker', 's2'), 'people.suspend')).toBe('out_of_scope');
    expect(teamCheck(sup, roles, mem('b', 'bm'), 'people.suspend')).toBe('above_you');
    expect(teamCheck(sup, roles, mem('w', 'worker'), 'people.suspend')).toBeNull();
  });
  it("counts the permissions held at the member's site only", () => {
    const mixed = actor(mem('k1', 'sup', 's1'), { ...mem('k2', 'bm', 's2'), user_id: 'u-k1' });
    expect(teamCheck(mixed, roles, mem('b', 'bm', 's1'), 'people.suspend')).toBe('above_you');
    expect(teamCheck(mixed, roles, mem('w', 'worker', 's1'), 'people.suspend')).toBeNull();
  });
  it('an owner is touched only by an owner', () => {
    expect(teamCheck(bm, roles, mem('o2', 'owner'), 'people.roles')).toBe('above_you');
    expect(teamCheck(owner, roles, mem('o2', 'owner'), 'people.roles')).toBeNull();
  });
});

describe('last owner (mirror of app.keep_an_owner)', () => {
  it('protects the only active owner', () => {
    const o1 = mem('o1', 'owner');
    const o2 = mem('o2', 'owner', 's1', null, false);
    expect(isLastOwner([o1, o2, mem('w', 'worker')], roles, o1)).toBe(true);
    const o3 = mem('o3', 'owner');
    expect(isLastOwner([o1, o3], roles, o1)).toBe(false);
    expect(isLastOwner([o1], roles, mem('w', 'worker'))).toBe(false);
  });
});
