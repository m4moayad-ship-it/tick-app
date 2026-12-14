'use client';

import type { Locale } from '@tick/i18n';
import type { MemberState } from '@tick/domain';
import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  CirclePlay,
  Crown,
  ShieldAlert,
  UserX,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, TextArea } from '@/components/ui/forms';
import { InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useDb } from '@/lib/use-db';

type Denial = 'self' | 'no_permission' | 'out_of_scope' | 'above_you';
interface Actions {
  state: MemberState;
  last_owner: boolean;
  role: boolean;
  suspend: boolean;
  reactivate: boolean;
  remove: boolean;
  transfer: boolean;
  denied: Denial | null;
  roles: string[];
}
type Verb = 'role' | 'suspend' | 'reactivate' | 'remove' | 'transfer';
type ErrorKey = 'seat_limit' | 'last_owner' | 'role_not_allowed' | 'failed';
interface RoleOption {
  id: string;
  key: string;
  name: unknown;
}

const STATE_STYLE: Record<MemberState, { icon: typeof CircleCheck; cls: string }> = {
  active: { icon: CircleCheck, cls: 'text-status-ready' },
  suspended: { icon: CirclePause, cls: 'text-status-late' },
  removed: { icon: UserX, cls: 'text-text-secondary' },
};

/** الحالة: لون + أيقونة + نص. */
export function MemberStateBadge({ state }: { state: MemberState }) {
  const t = useTranslations('console.people.team.state');
  const { icon: Icon, cls } = STATE_STYLE[state];
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-label font-semibold', cls)}>
      <Icon aria-hidden size={16} />
      {t(state)}
    </span>
  );
}

/**
 * إدارة العضوية: ما يظهر من أزرار تقرره القاعدة نفسها (team_member_actions)
 * بنفس فحوص التنفيذ، فلا يظهر زر يُرفض عند الضغط.
 */
export function MemberAdmin({
  membershipId,
  name,
  roleId,
  roles,
  onChanged,
}: {
  membershipId: string;
  name: string;
  roleId: string;
  roles: RoleOption[];
  onChanged: () => void;
}) {
  const t = useTranslations('console.people.team');
  const tp = useTranslations('console.people');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const [version, setVersion] = useState(0);
  const actions = useDb<Actions | null>(
    `team-actions:${membershipId}:${version}`,
    (db) => db.rpc('team_member_actions', { p_membership: membershipId }) as never,
  );
  const [confirm, setConfirm] = useState<'suspend' | 'remove' | 'transfer' | null>(null);
  const [reason, setReason] = useState('');
  const [myRole, setMyRole] = useState(roles.find((r) => r.key === 'branch_manager')?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Verb | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const label = (r: RoleOption) => lt(r.name as LocalizedText, locale);

  async function run(verb: Verb, args: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setDone(null);
    const db = (await import('@/lib/supabase/client')).supabaseBrowser();
    const fn = {
      role: 'team_set_role',
      suspend: 'team_suspend',
      reactivate: 'team_reactivate',
      remove: 'team_remove',
      transfer: 'team_transfer_ownership',
    }[verb];
    const { error: err } = await db.rpc(
      fn as 'team_set_role',
      {
        p_membership: membershipId,
        ...args,
      } as never,
    );
    setBusy(false);
    if (err) {
      const known = (['seat_limit', 'last_owner', 'role_not_allowed'] as const).find((k) =>
        err.message.includes(k),
      );
      setError(known ?? 'failed');
      return;
    }
    setConfirm(null);
    setReason('');
    setDone(verb);
    setVersion((v) => v + 1);
    onChanged();
  }

  if (!actions.data) return actions.loading ? <Skeleton className="h-24 rounded-lg" /> : null;
  const a = actions.data;
  const assignable = roles.filter((r) => a.roles.includes(r.id) || r.id === roleId);
  const nothing = !a.role && !a.suspend && !a.reactivate && !a.remove && !a.transfer;

  return (
    <section className="flex flex-col gap-3" aria-labelledby="member-admin-title">
      <h3 id="member-admin-title" className="flex items-center justify-between gap-2">
        <span className="text-label font-bold">{t('manage')}</span>
        <MemberStateBadge state={a.state} />
      </h3>

      {a.last_owner && <InlineAlert tone="info" icon={Crown} title={t('lastOwner')} />}
      {nothing && !a.last_owner && a.denied && (
        <p className="inline-flex items-center gap-2 text-label text-text-secondary">
          <ShieldAlert aria-hidden size={18} />
          {t(`denied.${a.denied}`)}
        </p>
      )}

      {a.role && (
        <label className="flex flex-col gap-1.5">
          <span className="text-label font-semibold">{tp('changeRole')}</span>
          <select
            value={roleId}
            disabled={busy}
            onChange={(e) => void run('role', { p_role: e.target.value })}
            aria-describedby="role-hint"
            className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
          >
            {assignable.map((r) => (
              <option key={r.id} value={r.id}>
                {label(r)}
              </option>
            ))}
          </select>
          <span id="role-hint" className="text-caption text-text-secondary">
            {t('roleHint')}
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {a.suspend && (
          <Button
            size="console"
            variant="secondary"
            icon={CirclePause}
            onClick={() => setConfirm('suspend')}
          >
            {t('suspend')}
          </Button>
        )}
        {a.reactivate && (
          <Button
            size="console"
            variant="tertiary"
            icon={CirclePlay}
            loading={busy}
            onClick={() => void run('reactivate', {})}
          >
            {t('reactivate')}
          </Button>
        )}
        {a.transfer && (
          <Button
            size="console"
            variant="secondary"
            icon={Crown}
            onClick={() => setConfirm('transfer')}
          >
            {t('transfer')}
          </Button>
        )}
        {a.remove && (
          <Button size="console" variant="ghost" icon={UserX} onClick={() => setConfirm('remove')}>
            {t('remove')}
          </Button>
        )}
      </div>

      <p role="status" className="text-label font-semibold text-status-ready empty:hidden">
        {done && (
          <span className="inline-flex items-center gap-2">
            <CircleCheck aria-hidden size={18} />
            {t(`done.${done}`)}
          </span>
        )}
      </p>
      {error && !confirm && (
        <p
          role="alert"
          className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
        >
          <CircleAlert aria-hidden size={18} />
          {t(`errors.${error}`)}
        </p>
      )}

      {confirm && (
        <Dialog
          open
          onClose={() => {
            setConfirm(null);
            setError(null);
          }}
          title={t(`${confirm}Title`, { name })}
          description={t(`${confirm}Body`, { name })}
          closeLabel={tc('close')}
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(
                confirm,
                confirm === 'transfer' ? { p_my_role: myRole || null } : { p_reason: reason },
              );
            }}
          >
            {confirm === 'transfer' ? (
              <Field htmlFor="my-new-role" label={t('myNewRole')}>
                <select
                  id="my-new-role"
                  value={myRole}
                  onChange={(e) => setMyRole(e.target.value)}
                  className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
                >
                  {roles
                    .filter((r) => r.key !== 'owner')
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {label(r)}
                      </option>
                    ))}
                </select>
              </Field>
            ) : (
              <Field htmlFor="member-reason" label={t('reason')}>
                <TextArea
                  id="member-reason"
                  maxLength={300}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
            )}
            {error && (
              <p
                role="alert"
                className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
              >
                <CircleAlert aria-hidden size={18} />
                {t(`errors.${error}`)}
              </p>
            )}
            <Button
              type="submit"
              size="console"
              variant={confirm === 'transfer' ? 'primary' : 'danger'}
              icon={confirm === 'suspend' ? CirclePause : confirm === 'remove' ? UserX : Crown}
              loading={busy}
            >
              {t(confirm)}
            </Button>
          </form>
        </Dialog>
      )}
    </section>
  );
}
