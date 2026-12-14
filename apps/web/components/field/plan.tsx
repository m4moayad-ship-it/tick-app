'use client';

import type { Locale } from '@tick/i18n';
import { Copy, Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FIELD_SELECT, FieldError, useFieldCall } from '@/components/field/board';
import { StaffStateBadge } from '@/components/field/staff-state';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { Card, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { clockText, personName, useBoard, type Board, type BoardPoint } from '@/lib/field';
import { useFmt } from '@/lib/format';
import { rpc } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Member = { user_id: string; profiles: { full_name: LocalizedText }; roles: { key: string } };

function shiftDay(day: string, delta: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** التوزيع اليومي: من في أي نقطة وأي مناوبة، مع نسخ توزيع الأمس. */
export function PlanTab({ site, today }: { site: string; today: string }) {
  const t = useTranslations('fieldOps');
  const fmt = useFmt();
  const [day, setDay] = useState(today);
  const board = useBoard(site, day);
  const { err, call } = useFieldCall(board.reload);
  const [copied, setCopied] = useState<number | null>(null);
  const members = useDb<Member[]>(
    `crew-field:${site}`,
    (db) =>
      db
        .from('memberships')
        .select('user_id, profiles(full_name), roles(key)')
        .eq('site_id', site)
        .eq('active', true) as never,
  );
  const b = board.data;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Field label={t('day')} htmlFor="plan-day">
            <TextInput
              id="plan-day"
              type="date"
              lang="en"
              min={today}
              value={day}
              onChange={(e) => e.target.value && setDay(e.target.value)}
            />
          </Field>
        </div>
        <Button
          size="console"
          variant="secondary"
          icon={Copy}
          onClick={async () => {
            const res = await rpc<number>('field_copy_day', {
              p_site: site,
              p_from: shiftDay(day, -1),
              p_to: day,
            });
            if (!res.error) {
              setCopied(res.data ?? 0);
              board.reload();
            }
          }}
        >
          {t('plan.copy')}
        </Button>
        <p role="status" className="text-label font-semibold text-status-ready">
          {copied !== null && t('plan.copied', { count: copied })}
        </p>
      </div>
      <h2 className="text-h2 font-bold">
        {t('plan.title', { day: fmt.dateLong(`${day}T09:00:00Z`) })}
      </h2>
      <FieldError code={err} />
      {!b ? (
        <Skeleton className="h-64 rounded-xl" />
      ) : b.points.length === 0 ? (
        <p className="text-body text-text-secondary">{t('noPointsHint')}</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {b.points.map((p) => (
            <PlanPoint key={p.id} p={p} b={b} members={members.data ?? []} call={call} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PlanPoint({
  p,
  b,
  members,
  call,
}: {
  p: BoardPoint;
  b: Board;
  members: Member[];
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = useTranslations('fieldOps');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const id = useId();
  const [user, setUser] = useState('');
  const [shift, setShift] = useState('');
  const [kind, setKind] = useState<'regular' | 'reserve'>('regular');
  const name = (x: LocalizedText | string) => personName(x, (y) => lt(y, locale));
  const pick = members.filter((m) => m.roles.key !== 'owner' && m.roles.key !== 'auditor');
  return (
    <Card as="li" className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-h2 font-bold">{lt(p.name, locale)}</h3>
        <span className="text-caption text-text-secondary">
          {t('points.minLabel', { n: p.min_staff })}
        </span>
      </div>
      {p.people.length === 0 ? (
        <p className="text-body text-text-secondary">{t('nobody')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {p.people.map((x) => (
            <li key={x.assignment} className="flex flex-wrap items-center gap-2 py-2">
              <span className="min-w-0 flex-1 text-label font-semibold">
                {name(x.name)}
                <span className="block text-caption font-normal text-text-secondary">
                  {t(`kind.${x.kind}`)} ·{' '}
                  {x.shift
                    ? `${lt(x.shift.name, locale)} ${clockText(fmt.time, x.shift.starts)} – ${clockText(fmt.time, x.shift.ends)}`
                    : t('allDay')}
                </span>
              </span>
              {b.today && <StaffStateBadge state={x.state} overdue={x.overdue} size="sm" />}
              <Button
                size="compact"
                variant="ghost"
                icon={X}
                aria-label={t('plan.remove', { name: name(x.name) })}
                onClick={() => call('field_unassign', { p_id: x.assignment })}
              >
                <span className="sr-only">{t('plan.remove', { name: name(x.name) })}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t('person')} htmlFor={`${id}-u`}>
          <select
            id={`${id}-u`}
            className={FIELD_SELECT}
            value={user}
            onChange={(e) => setUser(e.target.value)}
          >
            <option value="">{t('plan.pick')}</option>
            {pick.map((m) => (
              <option key={m.user_id} value={m.user_id}>
                {lt(m.profiles.full_name, locale)}
              </option>
            ))}
          </select>
        </Field>
        {b.shifts.length > 0 && (
          <Field label={t('shift')} htmlFor={`${id}-s`}>
            <select
              id={`${id}-s`}
              className={FIELD_SELECT}
              value={shift}
              onChange={(e) => setShift(e.target.value)}
            >
              <option value="">{t('allDay')}</option>
              {b.shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {lt(s.name, locale)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('kindLabel')} htmlFor={`${id}-k`}>
          <select
            id={`${id}-k`}
            className={FIELD_SELECT}
            value={kind}
            onChange={(e) => setKind(e.target.value as 'regular' | 'reserve')}
          >
            <option value="regular">{t('kind.regular')}</option>
            <option value="reserve">{t('kind.reserve')}</option>
          </select>
        </Field>
      </div>
      <Button
        size="console"
        icon={Plus}
        disabled={!user}
        onClick={async () => {
          const ok = await call('field_assign', {
            p_point: p.id,
            p_day: b.day,
            p_user: user,
            p_shift: shift || null,
            p_kind: kind,
          });
          if (ok) setUser('');
        }}
      >
        {t('plan.add')}
      </Button>
    </Card>
  );
}
