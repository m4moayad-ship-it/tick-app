'use client';

import { breakRemainingS, pointCoverage } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  AlarmClock,
  Check,
  Coffee,
  Footprints,
  Handshake,
  Hourglass,
  LifeBuoy,
  OctagonX,
  QrCode,
  ScanLine,
  Send,
  TriangleAlert,
  UserCheck,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { AttendanceQrDialog, QrScanDialog } from '@/components/field/qr-live';
import { CoverageBadge, RequestStatusLabel, StaffStateBadge } from '@/components/field/staff-state';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextInput } from '@/components/ui/forms';
import {
  Card,
  InlineAlert,
  SectionTitle,
  Skeleton,
  StateMessage,
} from '@/components/ui/primitives';
import { Illustration } from '@/components/illustrations';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import {
  clockText,
  personName,
  timerText,
  useBoard,
  type Board,
  type BoardPerson,
  type BoardPoint,
} from '@/lib/field';
import { useFmt, useNow } from '@/lib/format';
import { rpc, type TaskError } from '@/lib/tasks';

export const FIELD_SELECT =
  'min-h-touch-min w-full rounded-lg border border-border-input bg-surface px-3';

type Call = (fn: string, args: Record<string, unknown>) => Promise<boolean>;

/** ينفّذ دالة ويعرض الخطأ بنص مفهوم، ثم يعيد التحميل. */
export function useFieldCall(reload: () => void) {
  const [err, setErr] = useState<TaskError | null>(null);
  const call: Call = async (fn, args) => {
    setErr(null);
    const res = await rpc(fn, args);
    if (res.error) {
      setErr(res.error.code);
      return false;
    }
    reload();
    return true;
  };
  return { err, call };
}

export function FieldError({ code }: { code: TaskError | null }) {
  const te = useTranslations('run.errors');
  if (!code) return null;
  return <InlineAlert tone="danger" icon={TriangleAlert} title={te(code)} />;
}

/** اللوحة الحية: من في مكانه الآن، الاستراحات، النقاط الفارغة، وسد النقص. */
export function FieldBoard({ site, wide }: { site: string; wide?: boolean }) {
  const t = useTranslations('fieldOps');
  const tc = useTranslations('common');
  const board = useBoard(site, null);
  const { err, call } = useFieldCall(board.reload);
  const [fill, setFill] = useState<BoardPoint | null>(null);
  const b = board.data;
  if (!b) {
    return board.error ? (
      <StateMessage
        illustration={<Illustration name="error" />}
        title={board.error.includes('module_disabled') ? tc('moduleOffTitle') : tc('retry')}
        action={
          <Button variant="secondary" onClick={board.reload}>
            {tc('retry')}
          </Button>
        }
      />
    ) : (
      <Skeleton className="h-96 rounded-xl" />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <FieldError code={err} />
      <FieldTools b={b} site={site} call={call} reload={board.reload} />
      <Kpis b={b} />
      {b.points.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="team" />}
          title={t('noPoints')}
          body={t('noPointsHint')}
        />
      ) : (
        <ul className={cn('grid gap-3', wide && 'md:grid-cols-2 xl:grid-cols-3')}>
          {b.points.map((p) => (
            <PointCard key={p.id} p={p} b={b} onFill={() => setFill(p)} call={call} />
          ))}
        </ul>
      )}
      <CoversList b={b} call={call} />
      <FreeList b={b} />
      <HandoversList b={b} />
      {fill && <FillDialog point={fill} b={b} call={call} onClose={() => setFill(null)} />}
    </div>
  );
}

/** باركود الحضور ورجوع ينتظر التأكيد. */
function FieldTools({
  b,
  site,
  call,
  reload,
}: {
  b: Board;
  site: string;
  call: Call;
  reload: () => void;
}) {
  const t = useTranslations('fieldOps');
  const tr = useTranslations('field.return');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [qr, setQr] = useState(false);
  const [scan, setScan] = useState(false);
  const [scanErr, setScanErr] = useState<TaskError | null>(null);
  const canScan = b.return_confirm !== 'none' && b.confirm_by === 'scan';
  if (!b.qr && b.returns.length === 0 && !canScan) return null;
  return (
    <div className="flex flex-col gap-3">
      {(b.qr || canScan) && (
        <div className="flex flex-wrap gap-2">
          {b.qr && (
            <Button size="field" icon={QrCode} onClick={() => setQr(true)}>
              {t('qr.show')}
            </Button>
          )}
          {canScan && (
            <Button size="field" variant="secondary" icon={ScanLine} onClick={() => setScan(true)}>
              {t('returns.scan')}
            </Button>
          )}
        </div>
      )}
      <FieldError code={scanErr} />
      {b.returns.length > 0 && (
        <Card as="section" aria-labelledby="returns-title" className="flex flex-col gap-2 p-4">
          <h2
            id="returns-title"
            className="flex items-center gap-2 text-card-title font-bold text-status-checking"
          >
            <Hourglass aria-hidden size={20} /> {t('returns.title')}
          </h2>
          <ul className="divide-y divide-border">
            {b.returns.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-label font-bold">{lt(r.name, locale)}</span>
                  <span className="block text-caption text-text-secondary">
                    {t('returns.since', { time: fmt.time(r.requested_at) })}
                  </span>
                </span>
                <Button
                  size="compact"
                  icon={Check}
                  onClick={() => call('return_confirm', { p_id: r.id, p_accept: true })}
                >
                  {t('returns.confirm')}
                </Button>
                <Button
                  size="compact"
                  variant="ghost"
                  icon={X}
                  onClick={() => call('return_confirm', { p_id: r.id, p_accept: false })}
                >
                  {t('returns.reject')}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {qr && <AttendanceQrDialog site={site} onClose={() => setQr(false)} />}
      {scan && (
        <QrScanDialog
          kind="return"
          title={tr('scan')}
          hint={tr('scanHint')}
          onClose={() => setScan(false)}
          onToken={async (token) => {
            setScanErr(null);
            const res = await rpc('return_confirm_scan', { p_token: token });
            setScan(false);
            if (res.error) setScanErr(res.error.code);
            reload();
          }}
        />
      )}
    </div>
  );
}

function overdueOf(p: { state: string; since: string | null }, breakMinutes: number, now: Date) {
  return p.state === 'break' && p.since
    ? breakRemainingS(new Date(p.since), breakMinutes, now) < 0
    : false;
}

function Kpis({ b }: { b: Board }) {
  const t = useTranslations('fieldOps.kpi');
  const now = useNow(30_000);
  const people = [...b.points.flatMap((p) => p.people.filter((x) => x.user)), ...b.free];
  const seen = new Set<string>();
  const uniq = people.filter((p) => {
    const u = 'user' in p ? p.user : null;
    if (!u || seen.has(u)) return false;
    seen.add(u);
    return true;
  });
  const count = (s: string) => uniq.filter((p) => p.state === s).length;
  const waiting = new Set(b.returns.map((r) => r.user));
  const overdue = uniq.filter(
    (p) => !waiting.has(p.user ?? '') && overdueOf(p, b.break_minutes, now),
  ).length;
  const empty = b.points.filter(
    (p) => pointCoverage(p.people, p.min_staff).coverage === 'empty',
  ).length;
  const items: Array<{
    key: 'onDuty' | 'onBreak' | 'overdue' | 'offSite' | 'empty';
    n: number;
    icon: LucideIcon;
    tone: string;
  }> = [
    { key: 'onDuty', n: count('on_duty'), icon: UserCheck, tone: 'text-status-ready' },
    { key: 'onBreak', n: count('break'), icon: Coffee, tone: 'text-status-checking' },
    { key: 'overdue', n: overdue, icon: AlarmClock, tone: 'text-status-blocked' },
    { key: 'offSite', n: count('off_site'), icon: Footprints, tone: 'text-status-in-progress' },
    { key: 'empty', n: empty, icon: OctagonX, tone: 'text-status-blocked' },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {items.map(({ key, n, icon: Icon, tone }) => (
        <Card as="li" key={key} className="flex items-center gap-3 p-3">
          <Icon
            aria-hidden
            size={24}
            className={cn('shrink-0', n > 0 ? tone : 'text-text-tertiary')}
          />
          <div className="flex flex-col">
            <span className="text-h2 font-bold tabular-nums" lang="en">
              {n}
            </span>
            <span className="text-caption text-text-secondary">{t(key)}</span>
          </div>
        </Card>
      ))}
    </ul>
  );
}

function PersonRow({
  person,
  b,
  onRemove,
}: {
  person: BoardPerson;
  b: Board;
  onRemove?: () => void;
}) {
  const t = useTranslations('fieldOps');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow(person.state === 'break' ? 1000 : 30_000);
  const left =
    person.state === 'break' && person.since
      ? breakRemainingS(new Date(person.since), b.break_minutes, now)
      : null;
  const waiting = b.returns.some((r) => r.user === person.user);
  const overdue = !waiting && left !== null && left < 0;
  return (
    <li
      className={cn('flex flex-wrap items-center gap-2 py-2', !person.active_now && 'opacity-70')}
    >
      <span className="min-w-0 flex-1 text-label font-semibold">
        {personName(person.name, (x) => lt(x, locale))}
        {person.kind !== 'regular' && (
          <span className="ms-2 rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-bold text-primary">
            {t(`kind.${person.kind}`)}
          </span>
        )}
        {person.shift && (
          <span className="block text-caption font-normal text-text-secondary">
            {lt(person.shift.name, locale)} · {clockText(fmt.time, person.shift.starts)} –{' '}
            {clockText(fmt.time, person.shift.ends)}
          </span>
        )}
      </span>
      <StaffStateBadge state={person.state} overdue={overdue} size="sm" />
      {waiting ? (
        <span className="flex items-center gap-1 text-caption font-bold text-status-checking">
          <Hourglass aria-hidden size={14} /> {t('returns.waiting')}
        </span>
      ) : (
        left !== null && (
          <span
            className={cn(
              'text-caption font-bold tabular-nums',
              overdue ? 'text-status-blocked' : 'text-status-checking',
            )}
          >
            {overdue
              ? t('overdueBy', { time: timerText(left) })
              : t('breakLeft', { time: timerText(left) })}
          </span>
        )
      )}
      {onRemove && (
        <Button
          size="compact"
          variant="ghost"
          icon={X}
          onClick={onRemove}
          aria-label={t('plan.remove', { name: personName(person.name, (x) => lt(x, locale)) })}
        >
          <span className="sr-only">
            {t('plan.remove', { name: personName(person.name, (x) => lt(x, locale)) })}
          </span>
        </Button>
      )}
    </li>
  );
}

function PointCard({
  p,
  b,
  onFill,
  call,
}: {
  p: BoardPoint;
  b: Board;
  onFill: () => void;
  call: Call;
}) {
  const t = useTranslations('fieldOps');
  const locale = useLocale() as Locale;
  const cov = pointCoverage(p.people, p.min_staff);
  const needs = cov.coverage === 'empty' || cov.coverage === 'thin';
  return (
    <Card
      as="li"
      className={cn(
        'flex flex-col gap-2 p-4',
        cov.coverage === 'empty' && 'ring-2 ring-status-blocked',
        cov.coverage === 'thin' && 'ring-2 ring-status-checking',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-h2 font-bold">{lt(p.name, locale)}</h3>
        <CoverageBadge coverage={cov.coverage} size="sm" />
      </div>
      {cov.coverage !== 'idle' && (
        <p className="text-caption text-text-secondary">
          {t('presentOf', { present: cov.present, expected: cov.expected })}
        </p>
      )}
      {p.people.length === 0 ? (
        <p className="text-body text-text-secondary">{t('nobody')}</p>
      ) : (
        <ul className="divide-y divide-border">
          {p.people.map((x) => (
            <PersonRow
              key={x.assignment}
              person={x}
              b={b}
              onRemove={
                x.kind === 'temp' && b.today
                  ? () => void call('field_unassign', { p_id: x.assignment })
                  : undefined
              }
            />
          ))}
        </ul>
      )}
      {b.today && (
        <Button
          size="compact"
          variant={needs ? 'primary' : 'secondary'}
          icon={LifeBuoy}
          onClick={onFill}
        >
          {t('fill')}
        </Button>
      )}
    </Card>
  );
}

type FillMode = 'cover' | 'reserve' | 'temp';

function FillDialog({
  point,
  b,
  call,
  onClose,
}: {
  point: BoardPoint;
  b: Board;
  call: Call;
  onClose: () => void;
}) {
  const t = useTranslations('fieldOps');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const id = useId();
  const [mode, setMode] = useState<FillMode[]>(['cover']);
  const [user, setUser] = useState('');
  const [shift, setShift] = useState('');
  const [temp, setTemp] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const m = mode[0]!;
  // للتغطية: أي موظف ليس في هذه النقطة اليوم (من مناوبة أخرى أو غير موزّع)
  const here = new Set(point.people.map((x) => x.user).filter(Boolean));
  const others = new Map<string, LocalizedText>();
  for (const pt of b.points)
    for (const x of pt.people)
      if (x.user && !here.has(x.user) && typeof x.name !== 'string') others.set(x.user, x.name);
  for (const f of b.free) if (!f.on_leave) others.set(f.user, f.name);
  const candidates =
    m === 'reserve'
      ? b.free.filter((f) => !f.on_leave).map((f) => [f.user, f.name] as const)
      : [...others];
  const ready = m === 'temp' ? temp.trim().length >= 2 : user !== '';
  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={t('fillTitle', { point: lt(point.name, locale) })}
      closeLabel={tc('close')}
      footer={
        <Button
          fullWidth
          icon={m === 'cover' ? Send : UserPlus}
          loading={busy}
          disabled={!ready}
          onClick={async () => {
            setBusy(true);
            const ok =
              m === 'cover'
                ? await call('cover_request', {
                    p_point: point.id,
                    p_user: user,
                    p_shift: shift || null,
                    p_note: note || null,
                  })
                : await call('field_assign', {
                    p_point: point.id,
                    p_day: b.day,
                    p_user: m === 'temp' ? null : user,
                    p_shift: shift || null,
                    p_kind: m,
                    p_temp_name: m === 'temp' ? temp : null,
                  });
            setBusy(false);
            if (ok) onClose();
          }}
        >
          {m === 'cover' ? t('askCover') : m === 'reserve' ? t('assignReserve') : t('addTemp')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <p className="text-body text-text-secondary">{t('fillHint')}</p>
        <ChipGroup
          label={t('kindLabel')}
          value={mode}
          onChange={(v) => {
            setMode(v);
            setUser('');
          }}
          options={[
            { value: 'cover' as const, label: t('askCover'), icon: Send },
            { value: 'reserve' as const, label: t('assignReserve'), icon: Users },
            { value: 'temp' as const, label: t('addTemp'), icon: UserPlus },
          ]}
        />
        {m === 'temp' ? (
          <Field label={t('tempName')} htmlFor={`${id}-temp`}>
            <TextInput
              id={`${id}-temp`}
              value={temp}
              maxLength={80}
              onChange={(e) => setTemp(e.target.value)}
            />
          </Field>
        ) : (
          <Field label={t('person')} htmlFor={`${id}-u`}>
            <select
              id={`${id}-u`}
              className={FIELD_SELECT}
              value={user}
              onChange={(e) => setUser(e.target.value)}
            >
              <option value="">{t('plan.pick')}</option>
              {candidates.map(([u, name]) => (
                <option key={u} value={u}>
                  {lt(name, locale)}
                </option>
              ))}
            </select>
          </Field>
        )}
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
        {m === 'cover' && (
          <Field label={t('coverNote')} htmlFor={`${id}-n`}>
            <TextInput
              id={`${id}-n`}
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        )}
      </div>
    </Dialog>
  );
}

const COVER_TONE: Record<string, string> = {
  pending: 'text-status-checking',
  accepted: 'text-status-ready',
  declined: 'text-status-blocked',
  cancelled: 'text-text-tertiary',
};
const COVER_ICON: Record<string, LucideIcon> = {
  pending: AlarmClock,
  accepted: Check,
  declined: X,
  cancelled: X,
};

function CoversList({ b, call }: { b: Board; call: Call }) {
  const t = useTranslations('fieldOps');
  const locale = useLocale() as Locale;
  if (b.covers.length === 0) return null;
  const pointName = (id: string) => {
    const p = b.points.find((x) => x.id === id);
    return p ? lt(p.name, locale) : '';
  };
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle count={b.covers.length}>{t('covers')}</SectionTitle>
      <ul className="flex flex-col gap-2">
        {b.covers.map((c) => {
          const Icon = COVER_ICON[c.status]!;
          return (
            <Card as="li" key={c.id} className="flex flex-wrap items-center gap-3 p-3">
              <LifeBuoy aria-hidden size={18} className="text-text-secondary" />
              <span className="flex-1 text-label font-semibold">
                {lt(c.name, locale)} ← {pointName(c.point)}
              </span>
              <span
                className={cn(
                  'flex items-center gap-1 text-caption font-bold',
                  COVER_TONE[c.status],
                )}
              >
                <Icon aria-hidden size={14} /> {t(`coverStatus.${c.status}`)}
              </span>
              {c.status === 'pending' && (
                <Button
                  size="compact"
                  variant="ghost"
                  onClick={() => call('cover_cancel', { p_id: c.id })}
                >
                  {t('cancelCover')}
                </Button>
              )}
            </Card>
          );
        })}
      </ul>
    </section>
  );
}

function FreeList({ b }: { b: Board }) {
  const t = useTranslations('fieldOps');
  const locale = useLocale() as Locale;
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle count={b.free.length}>{t('free')}</SectionTitle>
      {b.free.length === 0 ? (
        <p className="text-body text-text-secondary">{t('freeEmpty')}</p>
      ) : (
        <Card as="div" className="p-3">
          <ul className="divide-y divide-border">
            {b.free.map((f) => (
              <li key={f.user} className="flex flex-wrap items-center gap-2 py-2">
                <span className="flex-1 text-label font-semibold">{lt(f.name, locale)}</span>
                {f.on_leave ? (
                  <span className="rounded-full bg-badge-cancelled-bg px-2 py-0.5 text-caption font-bold text-badge-cancelled-fg">
                    {t('onLeave')}
                  </span>
                ) : (
                  <StaffStateBadge state={f.state} overdue={f.overdue} size="sm" />
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

function HandoversList({ b }: { b: Board }) {
  const t = useTranslations('fieldOps');
  const th = useTranslations('field.handover');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const pointName = (id: string) => {
    const p = b.points.find((x) => x.id === id);
    return p ? lt(p.name, locale) : '';
  };
  return (
    <section className="flex flex-col gap-3">
      <SectionTitle count={b.handovers.length}>{t('handovers')}</SectionTitle>
      {b.handovers.length === 0 ? (
        <p className="text-body text-text-secondary">{t('handoverNone')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {b.handovers.map((h) => (
            <Card as="li" key={h.id} className="flex flex-col gap-1 p-3">
              <p className="flex items-center gap-2 text-label font-bold">
                <Handshake aria-hidden size={18} />
                {lt(h.from_name, locale)} · {pointName(h.point)} · {fmt.time(h.created_at)}
              </p>
              {h.pending && (
                <p className="text-body">
                  <span className="font-semibold">{th('pending')}: </span>
                  {h.pending}
                </p>
              )}
              {h.issues && (
                <p className="text-body text-status-blocked">
                  <span className="font-semibold">{th('issues')}: </span>
                  {h.issues}
                </p>
              )}
              <p className="flex items-center gap-1 text-caption font-semibold">
                {h.received_name && h.received_at ? (
                  <>
                    <Check aria-hidden size={14} className="text-status-ready" />
                    {t('received', {
                      name: lt(h.received_name, locale),
                      time: fmt.time(h.received_at),
                    })}
                  </>
                ) : (
                  <>
                    <AlarmClock aria-hidden size={14} className="text-status-checking" />
                    {t('notReceived')}
                  </>
                )}
              </p>
            </Card>
          ))}
        </ul>
      )}
    </section>
  );
}

/** طلبات الإجازة والاستئذان والتبديل بانتظار المشرف. */
export function RequestsInbox({ site }: { site: string }) {
  const t = useTranslations('fieldOps.requests');
  const tr = useTranslations('field.requests');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const board = useBoard(site, null);
  const { err, call } = useFieldCall(board.reload);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const id = useId();
  const reqs = board.data?.requests ?? [];
  const dayText = (x: string) => fmt.date(`${x}T09:00:00Z`);
  if (!board.data) return <Skeleton className="h-48 rounded-xl" />;
  return (
    <div className="flex flex-col gap-3">
      <FieldError code={err} />
      {reqs.length === 0 ? (
        <StateMessage illustration={<Illustration name="empty-requests" />} title={t('empty')} />
      ) : (
        <ul className="flex flex-col gap-3">
          {reqs.map((r) => (
            <Card as="li" key={r.id} className="flex flex-col gap-2 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-label font-bold">
                  {r.name ? lt(r.name, locale) : ''} · {tr(`kind.${r.kind}`)}
                </p>
                <RequestStatusLabel status={r.status} />
              </div>
              <p className="text-caption text-text-secondary">
                {r.kind === 'leave'
                  ? tr('range', { from: dayText(r.from_day), to: dayText(r.to_day) })
                  : r.kind === 'permission'
                    ? tr('hours', {
                        day: dayText(r.from_day),
                        from: clockText(fmt.time, r.from_time ?? '00:00'),
                        to: clockText(fmt.time, r.to_time ?? '00:00'),
                      })
                    : tr('swapLine', {
                        day: dayText(r.from_day),
                        name: r.swap_name ? lt(r.swap_name, locale) : '',
                      })}
              </p>
              <p className="text-body">{r.reason}</p>
              {r.status === 'pending_peer' ? (
                <p className="text-caption font-semibold text-text-secondary">{t('waitingPeer')}</p>
              ) : (
                <>
                  <Field label={t('note')} htmlFor={`${id}-${r.id}`}>
                    <TextInput
                      id={`${id}-${r.id}`}
                      value={notes[r.id] ?? ''}
                      maxLength={300}
                      onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                    />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="compact"
                      icon={Check}
                      onClick={() =>
                        call('staff_request_decide', {
                          p_id: r.id,
                          p_approve: true,
                          p_note: notes[r.id] || null,
                        })
                      }
                    >
                      {t('approve')}
                    </Button>
                    <Button
                      size="compact"
                      variant="secondary"
                      icon={X}
                      onClick={() =>
                        call('staff_request_decide', {
                          p_id: r.id,
                          p_approve: false,
                          p_note: notes[r.id] || null,
                        })
                      }
                    >
                      {t('reject')}
                    </Button>
                  </div>
                </>
              )}
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
