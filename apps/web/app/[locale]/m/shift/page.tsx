'use client';

import { pinProblem, requestProblem, type RequestKind } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  CalendarClock,
  CalendarOff,
  Check,
  ClipboardList,
  Handshake,
  Hourglass,
  KeyRound,
  LifeBuoy,
  MapPin,
  Plus,
  QrCode,
  Repeat,
  Send,
  TriangleAlert,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FieldShell } from '@/components/field/field-shell';
import { QrScanDialog, RotatingQr } from '@/components/field/qr-live';
import { RequestStatusLabel } from '@/components/field/staff-state';
import { StatusPanel } from '@/components/field/status-panel';
import { Illustration } from '@/components/illustrations';
import { NotificationBell } from '@/components/notification-bell';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextArea, TextInput } from '@/components/ui/forms';
import {
  Card,
  InlineAlert,
  SectionTitle,
  Skeleton,
  StateMessage,
} from '@/components/ui/primitives';
import { lt } from '@/demo/types';
import { clockText, personName, useFieldLive, type MyDay } from '@/lib/field';
import { useFmt } from '@/lib/format';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const SELECT = 'min-h-touch-min w-full rounded-lg border border-border-input bg-surface px-3';

/** "دوامي": مكانك اليوم، الحالة بضغطة، التسليم، طلبات التغطية، طلباتك، ورمز الكشك. */
export default function MyShiftPage() {
  const t = useTranslations('field');
  const te = useTranslations('run.errors');
  const tc = useTranslations('common');
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const me = session?.claims.sub ?? null;
  const day = useDb<MyDay>(
    co && me && `field-my-day:${co}:${me}`,
    (db) => db.rpc('field_my_day') as never,
    {
      offline: true,
    },
  );
  useFieldLive(day.reload, [
    'staff_status',
    'point_assignments',
    'cover_requests',
    'shift_handovers',
    'staff_requests',
    'attendance',
    'return_confirmations',
  ]);
  const [err, setErr] = useState<TaskError | null>(null);

  const call = async (fn: string, args: Record<string, unknown>) => {
    setErr(null);
    const res = await rpc(fn, args);
    if (res.error) {
      setErr(res.error.code);
      return false;
    }
    day.reload();
    return true;
  };

  const d = day.data;
  return (
    <FieldShell
      live
      hero={
        <header className="flex items-start justify-between gap-3 pt-2">
          <div className="flex flex-col gap-1">
            <h1 className="text-h1 font-bold">{t('title')}</h1>
            <p className="text-body text-text-secondary">{t('description')}</p>
          </div>
          <NotificationBell surface="field" />
        </header>
      }
    >
      {err && <InlineAlert tone="danger" icon={TriangleAlert} title={te(err)} />}
      {!d ? (
        day.error ? (
          <StateMessage
            illustration={<Illustration name="error" />}
            title={
              day.error.includes('module_disabled')
                ? t('off')
                : day.error === 'offline'
                  ? tc('offline')
                  : te('failed')
            }
            action={
              <Button variant="secondary" onClick={day.reload}>
                {tc('retry')}
              </Button>
            }
          />
        ) : (
          <Skeleton className="h-96 rounded-xl" />
        )
      ) : (
        <div className="flex flex-col gap-6">
          <PlaceCard d={d} />
          <Card className="flex flex-col gap-4 p-4">
            <SectionTitle>{t('statusTitle')}</SectionTitle>
            <StatusPanel
              state={d.state}
              since={d.since}
              checkedIn={d.checked_in}
              attendanceOn={d.attendance_on}
              breakMinutes={d.break_minutes}
              breakEnabled={d.break_enabled}
              pending={
                d.pending_return && (
                  <ReturnPending
                    r={d.pending_return}
                    onCancel={() => call('return_cancel', { p_id: d.pending_return!.id })}
                  />
                )
              }
              onSet={async (e) => {
                setErr(null);
                const res = await rpc<{ pending_return?: string | null }>('field_status_set', {
                  p_status: e,
                });
                if (res.error) {
                  setErr(res.error.code);
                  return false;
                }
                day.reload();
                return res.data?.pending_return ? 'pending' : true;
              }}
            />
          </Card>
          <ConfirmReturns d={d} call={call} onError={setErr} reload={day.reload} />
          {d.covers.map((c) => (
            <CoverCard
              key={c.id}
              c={c}
              onAnswer={(accept) => call('cover_answer', { p_id: c.id, p_accept: accept })}
            />
          ))}
          {d.peer_requests.map((r) => (
            <PeerCard
              key={r.id}
              r={r}
              onAnswer={(accept) => call('staff_request_peer', { p_id: r.id, p_accept: accept })}
            />
          ))}
          <Handover d={d} call={call} />
          <Requests d={d} call={call} />
          <PinCard has={d.has_pin} call={call} />
        </div>
      )}
    </FieldShell>
  );
}

function PlaceCard({ d }: { d: MyDay }) {
  const t = useTranslations('field');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const ltl = (x: Parameters<typeof lt>[0]) => lt(x, locale);
  return (
    <Card as="section" aria-labelledby="place-title" className="flex flex-col gap-3 p-4">
      <h2
        id="place-title"
        className="flex items-center gap-2 text-label font-semibold text-text-secondary"
      >
        <MapPin aria-hidden size={18} /> {t('place.title')}
      </h2>
      {d.assignments.length === 0 ? (
        <div className="flex flex-col gap-1">
          <p className="text-h2 font-bold">{t('place.none')}</p>
          <p className="text-body text-text-secondary">{t('place.noneHint')}</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {d.assignments.map((a) => (
            <li key={a.id} className="flex flex-col gap-1">
              <p className="flex flex-wrap items-center gap-2 text-h1 font-bold">
                {ltl(a.point.name)}
                {a.kind !== 'regular' && (
                  <span className="rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-bold text-primary">
                    {t(`kind.${a.kind}`)}
                  </span>
                )}
              </p>
              <p className="flex items-center gap-2 text-label text-text-secondary">
                <CalendarClock aria-hidden size={16} />
                {a.shift
                  ? t('place.shiftTime', {
                      name: ltl(a.shift.name),
                      from: clockText(fmt.time, a.shift.starts),
                      to: clockText(fmt.time, a.shift.ends),
                    })
                  : t('place.allDay')}
                {!a.active_now && <span className="font-semibold">· {t('place.later')}</span>}
              </p>
              <p className="flex items-center gap-2 text-label text-text-secondary">
                <Users aria-hidden size={16} />
                {a.mates.length
                  ? t('place.mates', { names: a.mates.map((m) => personName(m, ltl)).join('، ') })
                  : t('place.alone')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function CoverCard({
  c,
  onAnswer,
}: {
  c: MyDay['covers'][number];
  onAnswer: (accept: boolean) => Promise<boolean>;
}) {
  const t = useTranslations('field.cover');
  const locale = useLocale() as Locale;
  const [busy, setBusy] = useState(false);
  return (
    <InlineAlert
      tone="warning"
      icon={LifeBuoy}
      title={t('title')}
      action={
        <div className="flex flex-wrap gap-2">
          <Button
            icon={Check}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await onAnswer(true);
              setBusy(false);
            }}
          >
            {t('accept')}
          </Button>
          <Button variant="secondary" icon={X} disabled={busy} onClick={() => onAnswer(false)}>
            {t('decline')}
          </Button>
        </div>
      }
    >
      {t('body', { name: lt(c.from_name, locale), point: lt(c.point_name, locale) })}
      {c.note && <span className="block text-text-secondary">{c.note}</span>}
    </InlineAlert>
  );
}

function PeerCard({
  r,
  onAnswer,
}: {
  r: MyDay['peer_requests'][number];
  onAnswer: (accept: boolean) => Promise<boolean>;
}) {
  const t = useTranslations('field.requests');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  return (
    <InlineAlert
      tone="info"
      icon={Repeat}
      title={t('peerTitle')}
      action={
        <div className="flex flex-wrap gap-2">
          <Button icon={Check} onClick={() => onAnswer(true)}>
            {t('peerAccept')}
          </Button>
          <Button variant="secondary" icon={X} onClick={() => onAnswer(false)}>
            {t('peerDecline')}
          </Button>
        </div>
      }
    >
      {t('peerBody', { name: lt(r.name, locale), day: fmt.dateLong(`${r.from_day}T09:00:00Z`) })}
      <span className="block text-text-secondary">{r.reason}</span>
    </InlineAlert>
  );
}

function Handover({
  d,
  call,
}: {
  d: MyDay;
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = useTranslations('field.handover');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const id = useId();
  const [point, setPoint] = useState<string>(d.assignments[0]?.point.id ?? '');
  const [pending, setPending] = useState('');
  const [issues, setIssues] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  return (
    <section aria-labelledby={`${id}-t`} className="flex flex-col gap-3">
      <SectionTitle id={`${id}-t`}>{t('title')}</SectionTitle>
      {d.handovers_in.map((h) => (
        <Card key={h.id} className="flex flex-col gap-2 p-4">
          <p className="flex items-center gap-2 text-label font-bold">
            <Handshake aria-hidden size={18} />
            {t('inTitle', { name: lt(h.from_name, locale) })} · {lt(h.point_name, locale)} ·{' '}
            {fmt.time(h.created_at)}
          </p>
          {h.pending && (
            <p className="text-body">
              <span className="font-semibold">{t('pending')}: </span>
              {h.pending}
            </p>
          )}
          {h.issues && (
            <p className="text-body text-status-blocked">
              <span className="font-semibold">{t('issues')}: </span>
              {h.issues}
            </p>
          )}
          <Button icon={Check} onClick={() => call('handover_receive', { p_id: h.id })}>
            {t('receive')}
          </Button>
        </Card>
      ))}
      {d.handovers_out.map((h) => (
        <Card key={h.id} className="flex flex-col gap-1 p-4">
          <p className="text-label font-semibold">
            {t('sent')} · {fmt.time(h.created_at)}
          </p>
          <p className="text-caption text-text-secondary">
            {h.received_name && h.received_at
              ? t('receivedBy', {
                  name: lt(h.received_name, locale),
                  time: fmt.time(h.received_at),
                })
              : t('waiting')}
          </p>
        </Card>
      ))}
      {d.assignments.length === 0 ? (
        <p className="text-body text-text-secondary">{t('noPoint')}</p>
      ) : (
        <Card className="flex flex-col gap-3 p-4">
          <p className="text-label font-bold">{t('outTitle')}</p>
          <p className="text-caption text-text-secondary">{t('outHint')}</p>
          {d.assignments.length > 1 && (
            <Field label={t('point')} htmlFor={`${id}-p`}>
              <select
                id={`${id}-p`}
                className={SELECT}
                value={point}
                onChange={(e) => setPoint(e.target.value)}
              >
                {d.assignments.map((a) => (
                  <option key={a.id} value={a.point.id}>
                    {lt(a.point.name, locale)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label={t('pending')} htmlFor={`${id}-pe`}>
            <TextArea
              id={`${id}-pe`}
              value={pending}
              maxLength={1000}
              placeholder={t('pendingPh')}
              onChange={(e) => setPending(e.target.value)}
            />
          </Field>
          <Field label={t('issues')} htmlFor={`${id}-is`}>
            <TextArea
              id={`${id}-is`}
              value={issues}
              maxLength={1000}
              placeholder={t('issuesPh')}
              onChange={(e) => setIssues(e.target.value)}
            />
          </Field>
          <Button
            icon={Send}
            loading={busy}
            disabled={!pending.trim() && !issues.trim()}
            onClick={async () => {
              setBusy(true);
              const ok = await call('handover_leave', {
                p_point: point,
                p_pending: pending,
                p_issues: issues,
              });
              setBusy(false);
              if (ok) {
                setPending('');
                setIssues('');
                setSent(true);
              }
            }}
          >
            {t('send')}
          </Button>
          <p role="status" className="text-label font-semibold text-status-ready">
            {sent && t('sent')}
          </p>
        </Card>
      )}
    </section>
  );
}

function Requests({
  d,
  call,
}: {
  d: MyDay;
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = useTranslations('field.requests');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RequestKind[]>(['leave']);
  const [from, setFrom] = useState(d.day);
  const [to, setTo] = useState(d.day);
  const [fromTime, setFromTime] = useState('');
  const [toTime, setToTime] = useState('');
  const [peer, setPeer] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const k = kind[0]!;
  const problem = requestProblem({
    kind: k,
    fromDay: from,
    toDay: to,
    fromTime,
    toTime,
    swapWith: peer || null,
    reason,
    today: d.day,
  });
  const dayText = (x: string) => fmt.date(`${x}T09:00:00Z`);
  const KIND_ICON = { leave: CalendarOff, permission: CalendarClock, swap: Repeat };
  return (
    <section aria-labelledby={`${id}-t`} className="flex flex-col gap-3">
      <SectionTitle
        id={`${id}-t`}
        action={
          <Button size="compact" variant="secondary" icon={Plus} onClick={() => setOpen(true)}>
            {t('new')}
          </Button>
        }
      >
        {t('title')}
      </SectionTitle>
      {sent && (
        <p role="status" className="text-label font-semibold text-status-ready">
          {t('sent')}
        </p>
      )}
      {d.requests.length === 0 ? (
        <p className="text-body text-text-secondary">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {d.requests.map((r) => {
            const Icon = KIND_ICON[r.kind];
            return (
              <Card as="li" key={r.id} className="flex flex-col gap-1 p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-2 text-label font-bold">
                    <Icon aria-hidden size={18} />
                    {t(`kind.${r.kind}`)}
                  </p>
                  <RequestStatusLabel status={r.status} />
                </div>
                <p className="text-caption text-text-secondary">
                  {r.kind === 'leave'
                    ? t('range', { from: dayText(r.from_day), to: dayText(r.to_day) })
                    : r.kind === 'permission'
                      ? t('hours', {
                          day: dayText(r.from_day),
                          from: clockText(fmt.time, r.from_time ?? '00:00'),
                          to: clockText(fmt.time, r.to_time ?? '00:00'),
                        })
                      : t('swapLine', {
                          day: dayText(r.from_day),
                          name: r.swap_name ? lt(r.swap_name, locale) : '',
                        })}
                </p>
                {r.decision_note && (
                  <p className="text-caption">{t('note', { note: r.decision_note })}</p>
                )}
                {(r.status === 'pending' || r.status === 'pending_peer') && (
                  <div>
                    <Button
                      size="compact"
                      variant="ghost"
                      icon={X}
                      onClick={() => call('staff_request_cancel', { p_id: r.id })}
                    >
                      {t('cancel')}
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </ul>
      )}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        variant="sheet"
        title={t('new')}
        closeLabel={tc('close')}
        footer={
          <Button
            fullWidth
            icon={Send}
            loading={busy}
            disabled={problem !== null}
            disabledReason={problem ? t(`problem.${problem}`) : undefined}
            id={`${id}-send`}
            onClick={async () => {
              setBusy(true);
              const ok = await call('staff_request_create', {
                p_kind: k,
                p_from: from,
                p_to: k === 'leave' ? to : null,
                p_from_time: k === 'permission' ? fromTime : null,
                p_to_time: k === 'permission' ? toTime : null,
                p_swap_with: k === 'swap' ? peer : null,
                p_reason: reason,
              });
              setBusy(false);
              if (ok) {
                setOpen(false);
                setReason('');
                setSent(true);
              }
            }}
          >
            {t('send')}
          </Button>
        }
      >
        <div className="flex flex-col gap-4 p-4">
          <ChipGroup
            label={t('type')}
            value={kind}
            onChange={setKind}
            options={(['leave', 'permission', 'swap'] as const).map((x) => ({
              value: x,
              label: t(`kind.${x}`),
              icon: KIND_ICON[x],
            }))}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={k === 'leave' ? t('from') : t('day')} htmlFor={`${id}-from`}>
              <TextInput
                id={`${id}-from`}
                type="date"
                min={d.day}
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            {k === 'leave' && (
              <Field label={t('to')} htmlFor={`${id}-to`}>
                <TextInput
                  id={`${id}-to`}
                  type="date"
                  min={from}
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </Field>
            )}
            {k === 'permission' && (
              <>
                <Field label={t('fromTime')} htmlFor={`${id}-ft`}>
                  <TextInput
                    id={`${id}-ft`}
                    type="time"
                    value={fromTime}
                    onChange={(e) => setFromTime(e.target.value)}
                  />
                </Field>
                <Field label={t('toTime')} htmlFor={`${id}-tt`}>
                  <TextInput
                    id={`${id}-tt`}
                    type="time"
                    value={toTime}
                    onChange={(e) => setToTime(e.target.value)}
                  />
                </Field>
              </>
            )}
            {k === 'swap' && (
              <Field label={t('swapWith')} htmlFor={`${id}-peer`}>
                <select
                  id={`${id}-peer`}
                  className={SELECT}
                  value={peer}
                  onChange={(e) => setPeer(e.target.value)}
                >
                  <option value="">{t('pickColleague')}</option>
                  {d.colleagues.map((c) => (
                    <option key={c.user} value={c.user}>
                      {lt(c.name, locale)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          <Field label={t('reason')} htmlFor={`${id}-r`}>
            <TextArea
              id={`${id}-r`}
              value={reason}
              maxLength={500}
              placeholder={t('reasonPh')}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </div>
      </Dialog>
    </section>
  );
}

function PinCard({
  has,
  call,
}: {
  has: boolean;
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = useTranslations('field.pin');
  const id = useId();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const problem = pinProblem(pin);
  const mismatch = again.length === 4 && again !== pin;
  return (
    <Card as="section" aria-labelledby={`${id}-t`} className="flex flex-col gap-3 p-4">
      <h2 id={`${id}-t`} className="flex items-center gap-2 text-label font-bold">
        <KeyRound aria-hidden size={18} /> {t('title')}
      </h2>
      <p className="text-body text-text-secondary">{t('body')}</p>
      <p className="flex items-center gap-2 text-label font-semibold">
        {has || saved ? (
          <>
            <Check aria-hidden size={18} className="text-status-ready" /> {t('has')}
          </>
        ) : (
          <>
            <ClipboardList aria-hidden size={18} className="text-text-tertiary" /> {t('none')}
          </>
        )}
      </p>
      {saved && (
        <p role="status" className="text-label font-semibold text-status-ready">
          {t('saved')}
        </p>
      )}
      {!open ? (
        <div>
          <Button variant="secondary" icon={KeyRound} onClick={() => setOpen(true)}>
            {has || saved ? t('change') : t('set')}
          </Button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label={t('label')}
            htmlFor={`${id}-a`}
            error={pin.length === 4 && problem ? t(problem) : undefined}
          >
            <TextInput
              id={`${id}-a`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              type="password"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </Field>
          <Field
            label={t('confirm')}
            htmlFor={`${id}-b`}
            error={mismatch ? t('mismatch') : undefined}
          >
            <TextInput
              id={`${id}-b`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              type="password"
              value={again}
              onChange={(e) => setAgain(e.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </Field>
          <div className="sm:col-span-2">
            <Button
              icon={Check}
              loading={busy}
              disabled={problem !== null || again !== pin}
              onClick={async () => {
                setBusy(true);
                const ok = await call('pin_set', { p_pin: pin });
                setBusy(false);
                if (ok) {
                  setSaved(true);
                  setOpen(false);
                  setPin('');
                  setAgain('');
                }
              }}
            >
              {t('save')}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** "رجعت" ينتظر التأكيد: إشعار للمؤكِّد، أو باركود يتجدد يمسحه المشرف أو الزميل. */
function ReturnPending({
  r,
  onCancel,
}: {
  r: NonNullable<MyDay['pending_return']>;
  onCancel: () => Promise<boolean>;
}) {
  const t = useTranslations('field.return');
  const ts = useTranslations('field.scan');
  const fmt = useFmt();
  return (
    <div className="flex flex-col gap-3 rounded-xl bg-status-checking-subtle p-4">
      <p className="flex items-center gap-2 text-label font-bold text-status-checking">
        <Hourglass aria-hidden size={20} /> {t('pendingTitle')} · {fmt.time(r.requested_at)}
      </p>
      {r.method === 'scan' ? (
        <>
          <p className="text-body text-text">
            {r.mode === 'supervisor' ? t('showQrSupervisor') : t('showQrPeer')}
          </p>
          <RotatingQr
            kind="return"
            alt={t('qrAlt')}
            refreshLabel={() => ts('refresh')}
            fetchToken={async () => {
              const res = await rpc<{ token: string }>('return_qr', { p_id: r.id });
              return res.data?.token ?? null;
            }}
          />
        </>
      ) : (
        <p className="text-body text-text">
          {r.mode === 'supervisor' ? t('pendingSupervisor') : t('pendingPeer')}
        </p>
      )}
      <div>
        <Button size="compact" variant="ghost" icon={X} onClick={() => void onCancel()}>
          {t('cancel')}
        </Button>
      </div>
    </div>
  );
}

/** زملاء ينتظرون تأكيد رجوعهم: ضغطة، أو مسح باركود في جوالهم. */
function ConfirmReturns({
  d,
  call,
  onError,
  reload,
}: {
  d: MyDay;
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
  onError: (e: TaskError | null) => void;
  reload: () => void;
}) {
  const t = useTranslations('field.return');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [scan, setScan] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  if (d.confirm_requests.length === 0 && !d.can_scan_return && !done) return null;
  return (
    <Card as="section" aria-labelledby="confirm-returns" className="flex flex-col gap-3 p-4">
      <h2 id="confirm-returns" className="flex items-center gap-2 text-card-title font-bold">
        <UserCheck aria-hidden size={20} /> {t('confirmTitle')}
      </h2>
      {d.confirm_requests.length > 0 && (
        <ul className="flex flex-col gap-2">
          {d.confirm_requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-bg p-3">
              <span className="min-w-0 flex-1">
                <span className="block text-label font-bold">{lt(r.name, locale)}</span>
                <span className="block text-caption text-text-secondary">
                  {t('confirmBody', { time: fmt.time(r.requested_at) })}
                </span>
              </span>
              <Button
                size="compact"
                icon={Check}
                onClick={() => call('return_confirm', { p_id: r.id, p_accept: true })}
              >
                {t('confirm')}
              </Button>
              <Button
                size="compact"
                variant="ghost"
                icon={X}
                onClick={() => call('return_confirm', { p_id: r.id, p_accept: false })}
              >
                {t('reject')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {d.can_scan_return && (
        <Button variant="secondary" icon={QrCode} fullWidth onClick={() => setScan(true)}>
          {t('scan')}
        </Button>
      )}
      <p role="status" className="min-h-6 text-label font-semibold text-status-ready">
        {done && t('confirmed', { name: done })}
      </p>
      {scan && (
        <QrScanDialog
          kind="return"
          title={t('scan')}
          hint={t('scanHint')}
          onClose={() => setScan(false)}
          onToken={async (token) => {
            onError(null);
            const res = await rpc<{ name: Parameters<typeof lt>[0] }>('return_confirm_scan', {
              p_token: token,
            });
            setScan(false);
            if (res.error) return onError(res.error.code);
            setDone(lt(res.data.name, locale));
            reload();
          }}
        />
      )}
    </Card>
  );
}
