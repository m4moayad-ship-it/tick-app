'use client';

import type { Tables } from '@tick/db-types';
import { DEFAULT_ATTENDANCE_METHODS, type AttendanceMethods } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Camera,
  Check,
  ClipboardPen,
  CloudOff,
  Crosshair,
  Download,
  Gauge,
  Hourglass,
  MapPinOff,
  MonitorSmartphone,
  QrCode,
  Repeat2,
  RotateCw,
  Timer,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { AttendanceQrDialog } from '@/components/field/qr-live';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextArea, TextInput } from '@/components/ui/forms';
import { Avatar, Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { riyadhToday } from '@/lib/scheduling';
import { supabaseBrowser } from '@/lib/supabase/client';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Flag =
  | 'low_accuracy'
  | 'mock_location'
  | 'stale_position'
  | 'impossible_speed'
  | 'repeated_position'
  | 'offline';
type DayRecord = {
  id: string;
  check_in_at: string;
  check_out_at: string | null;
  late_minutes: number;
  early_minutes: number;
  flags: Flag[];
  review: 'ok' | 'pending' | 'approved' | 'rejected';
  review_note: string | null;
  /** فارغة لسجل الباركود وحده */
  distance_m: number | null;
  accuracy_m: number | null;
  selfie_path: string | null;
  source: 'device' | 'correction' | 'kiosk' | 'qr';
  /** من عرض باركود الحضور */
  verified_by: LocalizedText | null;
  simulated: boolean;
};
type DayRequest = {
  id: string;
  kind: 'missed_check_in' | 'missed_check_out';
  check_in_at: string | null;
  check_out_at: string | null;
  reason: string;
  status: string;
  created_at: string;
};
type DayPerson = {
  user_id: string;
  name: LocalizedText;
  shifts: Array<{ id: string; name: LocalizedText; starts_at: string; ends_at: string }>;
  records: DayRecord[];
  requests: DayRequest[];
};
type Day = { day: string; grace_minutes: number; people: DayPerson[] };
type Filter = 'all' | 'late' | 'absent' | 'flagged' | 'requests';

const FLAG_ICON: Record<Flag, typeof Crosshair> = {
  low_accuracy: Crosshair,
  mock_location: MapPinOff,
  stale_position: Timer,
  impossible_speed: Gauge,
  repeated_position: Repeat2,
  offline: CloudOff,
};

function SelfieDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const t = useTranslations('console.attendance');
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    void supabaseBrowser()
      .storage.from('attendance-photos')
      .createSignedUrl(path, 600)
      .then(({ data }) => setUrl(data?.signedUrl ?? null));
  }, [path]);
  return (
    <Dialog open onClose={onClose} title={t('selfie')} closeLabel={t('close')}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- رابط مؤقت من مخزن خاص
        <img src={url} alt={t('selfie')} className="w-full rounded-lg" />
      ) : (
        <Skeleton className="aspect-[3/4] w-full rounded-lg" />
      )}
    </Dialog>
  );
}

/** الحضور (البرومبت §10.8.8): العرض اليومي بخط زمني، المراجعة والطلبات، من القاعدة */
export default function AttendancePage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const [siteId, setSiteId] = useState<string | null>(null);
  const [day, setDay] = useState(riyadhToday());
  const [filter, setFilter] = useState<Filter[]>(['all']);
  const [selfie, setSelfie] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<{
    kind: 'review' | 'request';
    id: string;
    approve: boolean;
  } | null>(null);
  const sites = useDb<Tables<'sites'>[]>(co && `sites:${co}`, (db) =>
    db.from('sites').select('*').eq('company_id', co!).order('created_at'),
  );
  const site = siteId ?? session?.claims.site_id ?? sites.data?.[0]?.id ?? null;
  const data = useDb<Day>(
    co && site && `att-day:${site}:${day}`,
    (db) => db.rpc('attendance_day', { p_site: site!, p_day: day }) as never,
  );
  const canManage = useDb<boolean>(co && `can-att:${co}`, (db) =>
    db.rpc('i_can', { perm: 'attendance.manage' }),
  );
  const qrOn =
    {
      ...DEFAULT_ATTENDANCE_METHODS,
      ...(session?.settings as { attendance?: { methods?: Partial<AttendanceMethods> } } | null)
        ?.attendance?.methods,
    }.qr !== 'off';
  const [qr, setQr] = useState(false);

  // تحديث لحظي: دخول أو طلب جديد في الموقع
  useEffect(() => {
    if (!co) return;
    const db = supabaseBrowser();
    const ch = db
      .channel(`att-console:${co}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'attendance', filter: `company_id=eq.${co}` },
        () => data.reload(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'attendance_requests',
          filter: `company_id=eq.${co}`,
        },
        () => data.reload(),
      )
      .subscribe();
    return () => {
      void db.removeChannel(ch);
    };
    // data.reload ثابت المعنى؛ نعيد الاشتراك عند تغيّر الشركة فقط
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [co]);

  const d = data.data;
  const grace = d?.grace_minutes ?? 5;
  const isAbsent = (p: DayPerson) =>
    p.records.length === 0 &&
    p.shifts.some((s) => new Date(s.starts_at).getTime() + (grace + 15) * 60_000 < now.getTime());
  const isLate = (p: DayPerson) => p.records.some((r) => r.late_minutes > 0);
  const isFlagged = (p: DayPerson) => p.records.some((r) => r.review === 'pending');
  const hasRequest = (p: DayPerson) => p.requests.some((r) => r.status === 'pending');
  const people = (d?.people ?? []).filter((p) =>
    filter[0] === 'late'
      ? isLate(p)
      : filter[0] === 'absent'
        ? isAbsent(p)
        : filter[0] === 'flagged'
          ? isFlagged(p)
          : filter[0] === 'requests'
            ? hasRequest(p)
            : true,
  );
  const counts = {
    present: (d?.people ?? []).filter((p) => p.records.some((r) => r.review !== 'rejected')).length,
    late: (d?.people ?? []).filter(isLate).length,
    absent: (d?.people ?? []).filter(isAbsent).length,
    flagged: (d?.people ?? []).filter(isFlagged).length,
    requests: (d?.people ?? []).filter(hasRequest).length,
  };

  // الخط الزمني: من أبكر بداية -1 ساعة إلى أبعد نهاية +1 ساعة (ضمن اليوم)
  const dayStart = new Date(`${day}T00:00:00+03:00`).getTime();
  const allTimes = (d?.people ?? [])
    .flatMap((p) => [
      ...p.shifts.flatMap((s) => [s.starts_at, s.ends_at]),
      ...p.records.flatMap((r) => [r.check_in_at, r.check_out_at ?? r.check_in_at]),
    ])
    .map((x) => (new Date(x).getTime() - dayStart) / 3_600_000);
  const startHour = Math.max(0, Math.floor(Math.min(4, ...allTimes)) - 1);
  const endHour = Math.min(30, Math.ceil(Math.max(20, ...allTimes)) + 1);
  const pos = (iso: string) =>
    Math.min(
      100,
      Math.max(
        0,
        (((new Date(iso).getTime() - dayStart) / 3_600_000 - startHour) / (endHour - startHour)) *
          100,
      ),
    );
  const ticks = Array.from(
    { length: Math.floor((endHour - startHour) / 3) + 1 },
    (_, i) => startHour + i * 3,
  );
  const isToday = day === riyadhToday(now);

  function exportCsv() {
    const rows = [
      [
        t('console.attendance.csv.name'),
        t('console.attendance.csv.shift'),
        t('console.attendance.csv.in'),
        t('console.attendance.csv.out'),
        t('console.attendance.csv.late'),
        t('console.attendance.csv.early'),
        t('console.attendance.csv.status'),
      ],
      ...(d?.people ?? []).flatMap((p) =>
        (p.records.length ? p.records : [null]).map((r) => [
          lt(p.name, locale),
          p.shifts.map((s) => lt(s.name, locale)).join(' / '),
          r ? fmt.time(r.check_in_at) : '',
          r?.check_out_at ? fmt.time(r.check_out_at) : '',
          r ? String(r.late_minutes) : '',
          r ? String(r.early_minutes) : '',
          r
            ? t(`console.attendance.review.${r.review}`)
            : isAbsent(p)
              ? t('console.attendance.absent')
              : '',
        ]),
      ),
    ];
    const csv =
      '﻿' + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `attendance-${day}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      <PageHeader
        title={t('console.nav.attendance')}
        description={fmt.dateLong(`${day}T09:00:00Z`)}
        actions={
          <>
            {qrOn && canManage.data && site && (
              <Button size="console" icon={QrCode} onClick={() => setQr(true)}>
                {t('fieldOps.qr.show')}
              </Button>
            )}
            <Button
              size="console"
              variant="secondary"
              icon={Download}
              disabled={!d}
              onClick={exportCsv}
            >
              {t('console.attendance.export')}
            </Button>
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        {(sites.data?.length ?? 0) > 1 && (
          <select
            aria-label={t('console.panel.site')}
            value={site ?? ''}
            onChange={(e) => setSiteId(e.target.value)}
            className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3 text-label font-semibold"
          >
            {sites.data!.map((s) => (
              <option key={s.id} value={s.id}>
                {lt(s.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        )}
        <div className="w-44">
          <TextInput
            type="date"
            lang="en"
            aria-label={t('console.attendance.day')}
            value={day}
            max={riyadhToday(now)}
            onChange={(e) => e.target.value && setDay(e.target.value)}
          />
        </div>
        <ChipGroup
          label={t('console.attendance.filterLabel')}
          value={filter}
          onChange={(v) => setFilter(v as Filter[])}
          options={(['all', 'late', 'absent', 'flagged', 'requests'] as Filter[]).map((f) => ({
            value: f,
            label: t(`console.attendance.filters.${f}`),
            count: f === 'all' ? undefined : counts[f],
          }))}
        />
      </div>

      {d && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(['present', 'late', 'absent', 'flagged'] as const).map((k) => (
            <Card key={k} className="flex flex-col gap-1 p-4">
              <span className="text-label text-text-secondary">
                {t(`console.attendance.stat.${k}`)}
              </span>
              <span
                className={cn(
                  'text-h1 font-bold tabular-nums',
                  k === 'present'
                    ? 'text-status-ready'
                    : counts[k]
                      ? k === 'late'
                        ? 'text-status-late'
                        : k === 'absent'
                          ? 'text-status-blocked'
                          : 'text-status-checking'
                      : 'text-text',
                )}
              >
                {fmt.number(counts[k])}
              </span>
            </Card>
          ))}
        </div>
      )}

      {data.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button size="console" variant="secondary" icon={RotateCw} onClick={data.reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !d ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : people.length === 0 ? (
        <Card className="p-8 text-center text-body text-text-secondary">
          {t('console.attendance.empty')}
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <div className="min-w-[52rem]">
            <div className="grid grid-cols-[16rem_1fr] border-b border-border">
              <span />
              <div className="relative h-8" aria-hidden>
                {ticks.map((h) => (
                  <span
                    key={h}
                    className="absolute top-2 -translate-x-1/2 text-caption tabular-nums text-text-tertiary rtl:translate-x-1/2"
                    style={{
                      insetInlineStart: `${((h - startHour) / (endHour - startHour)) * 100}%`,
                    }}
                  >
                    {String(h % 24).padStart(2, '0')}:00
                  </span>
                ))}
                {isToday && (
                  <span
                    className="absolute inset-y-0 w-px bg-primary"
                    style={{ insetInlineStart: `${pos(now.toISOString())}%` }}
                  />
                )}
              </div>
            </div>
            <ul>
              {people.map((p) => {
                const absent = isAbsent(p);
                return (
                  <li
                    key={p.user_id}
                    className="grid grid-cols-[16rem_1fr] items-stretch border-b border-border last:border-0"
                  >
                    <div className="flex flex-col gap-1.5 p-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={lt(p.name, locale)} size={32} />
                        <span className="flex min-w-0 flex-col">
                          <span className="truncate text-label font-semibold">
                            {lt(p.name, locale)}
                          </span>
                          <span className="truncate text-caption text-text-secondary">
                            {p.shifts.length
                              ? p.shifts
                                  .map((s) => `${lt(s.name, locale)} ${fmt.time(s.starts_at)}`)
                                  .join(' · ')
                              : t('console.attendance.noShift')}
                          </span>
                        </span>
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5 text-caption">
                        {absent && (
                          <span className="rounded-full bg-status-blocked-subtle px-2 py-0.5 font-bold text-status-blocked">
                            {t('console.attendance.absent')}
                          </span>
                        )}
                        {p.records.map((r) => (
                          <span key={r.id} className="inline-flex items-center gap-1.5">
                            <span className="tabular-nums text-text-secondary">
                              {fmt.time(r.check_in_at)}–
                              {r.check_out_at ? fmt.time(r.check_out_at) : '…'}
                            </span>
                            {r.late_minutes > 0 && (
                              <span className="font-semibold text-status-late">
                                {t('console.attendance.late', {
                                  duration: fmt.duration(r.late_minutes),
                                })}
                              </span>
                            )}
                            {r.early_minutes > 0 && (
                              <span className="font-semibold text-status-checking">
                                {t('console.attendance.early', {
                                  duration: fmt.duration(r.early_minutes),
                                })}
                              </span>
                            )}
                            {r.source === 'correction' && (
                              <span className="inline-flex items-center gap-0.5 text-text-secondary">
                                <ClipboardPen aria-hidden size={12} />
                                {t('console.attendance.corrected')}
                              </span>
                            )}
                            {r.source === 'qr' && (
                              <span className="inline-flex items-center gap-0.5 text-text-secondary">
                                <QrCode aria-hidden size={12} />
                                {t('console.attendance.byQr', {
                                  name: r.verified_by ? lt(r.verified_by, locale) : '—',
                                })}
                              </span>
                            )}
                            {r.source === 'kiosk' && (
                              <span className="inline-flex items-center gap-0.5 text-text-secondary">
                                <MonitorSmartphone aria-hidden size={12} />
                                {t('console.attendance.byKiosk')}
                              </span>
                            )}
                            {r.selfie_path && (
                              <button
                                type="button"
                                onClick={() => setSelfie(r.selfie_path)}
                                aria-label={t('console.attendance.selfie')}
                                className="inline-flex items-center text-primary"
                              >
                                <Camera aria-hidden size={14} />
                              </button>
                            )}
                          </span>
                        ))}
                      </span>
                      {p.records
                        .filter(
                          (r) =>
                            r.flags.length || r.review === 'pending' || r.review === 'rejected',
                        )
                        .map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-col gap-1 rounded-md bg-status-checking-subtle p-2"
                          >
                            <span className="flex flex-wrap gap-1.5 text-caption font-semibold text-status-checking">
                              {r.flags.map((f) => {
                                const Icon = FLAG_ICON[f];
                                return (
                                  <span key={f} className="inline-flex items-center gap-1">
                                    <Icon aria-hidden size={12} />
                                    {t(`console.attendance.flags.${f}`)}
                                  </span>
                                );
                              })}
                            </span>
                            <span className="text-caption text-text-secondary">
                              {t('console.attendance.reviewState', {
                                state: t(`console.attendance.review.${r.review}`),
                              })}
                              {r.review_note && ` · ${r.review_note}`}
                            </span>
                            {r.review === 'pending' && canManage.data && (
                              <span className="flex gap-2">
                                <Button
                                  size="compact"
                                  variant="secondary"
                                  icon={Check}
                                  onClick={() =>
                                    setDeciding({ kind: 'review', id: r.id, approve: true })
                                  }
                                >
                                  {t('console.attendance.approve')}
                                </Button>
                                <Button
                                  size="compact"
                                  variant="ghost"
                                  icon={X}
                                  onClick={() =>
                                    setDeciding({ kind: 'review', id: r.id, approve: false })
                                  }
                                >
                                  {t('console.attendance.reject')}
                                </Button>
                              </span>
                            )}
                          </div>
                        ))}
                      {p.requests
                        .filter((r) => r.status === 'pending')
                        .map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-col gap-1 rounded-md bg-status-in-progress-subtle p-2"
                          >
                            <span className="inline-flex items-center gap-1 text-caption font-semibold text-status-in-progress">
                              <Hourglass aria-hidden size={12} />
                              {t(`attendance.requestKind.${r.kind}`)} ·{' '}
                              {fmt.date(r.check_in_at ?? r.check_out_at ?? r.created_at)}{' '}
                              {r.check_in_at && fmt.time(r.check_in_at)}
                              {r.check_out_at && `–${fmt.time(r.check_out_at)}`}
                            </span>
                            <span className="text-caption text-text-secondary">{r.reason}</span>
                            {canManage.data && (
                              <span className="flex gap-2">
                                <Button
                                  size="compact"
                                  variant="secondary"
                                  icon={Check}
                                  onClick={() =>
                                    setDeciding({ kind: 'request', id: r.id, approve: true })
                                  }
                                >
                                  {t('console.attendance.approve')}
                                </Button>
                                <Button
                                  size="compact"
                                  variant="ghost"
                                  icon={X}
                                  onClick={() =>
                                    setDeciding({ kind: 'request', id: r.id, approve: false })
                                  }
                                >
                                  {t('console.attendance.reject')}
                                </Button>
                              </span>
                            )}
                          </div>
                        ))}
                    </div>
                    <div className="relative min-h-14 px-2">
                      <div className="absolute inset-x-2 top-1/2 h-px bg-border" aria-hidden />
                      {p.shifts.map((s) => (
                        <span
                          key={s.id}
                          className="absolute top-1/2 h-7 -translate-y-1/2 rounded-md border border-dashed border-border-strong bg-bg"
                          style={{
                            insetInlineStart: `${pos(s.starts_at)}%`,
                            width: `${Math.max(1, pos(s.ends_at) - pos(s.starts_at))}%`,
                          }}
                          title={`${lt(s.name, locale)} ${fmt.time(s.starts_at)}–${fmt.time(s.ends_at)}`}
                        />
                      ))}
                      {p.records.map((r) => (
                        <span
                          key={r.id}
                          className={cn(
                            'absolute top-1/2 h-4 -translate-y-1/2 rounded-full',
                            r.review === 'rejected'
                              ? 'bg-status-blocked/40'
                              : r.review === 'pending'
                                ? 'bg-status-checking'
                                : r.late_minutes > 0
                                  ? 'bg-status-late'
                                  : 'bg-status-ready',
                          )}
                          style={{
                            insetInlineStart: `${pos(r.check_in_at)}%`,
                            width: `${Math.max(1, (r.check_out_at ? pos(r.check_out_at) : isToday ? pos(now.toISOString()) : pos(r.check_in_at) + 1) - pos(r.check_in_at))}%`,
                          }}
                          title={`${fmt.time(r.check_in_at)} – ${r.check_out_at ? fmt.time(r.check_out_at) : '…'}`}
                        />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </Card>
      )}

      {selfie && <SelfieDialog path={selfie} onClose={() => setSelfie(null)} />}
      {qr && site && <AttendanceQrDialog site={site} onClose={() => setQr(false)} />}
      {deciding && (
        <DecisionDialog
          deciding={deciding}
          onClose={() => setDeciding(null)}
          onDone={() => {
            setDeciding(null);
            data.reload();
          }}
        />
      )}
    </>
  );
}

function DecisionDialog({
  deciding,
  onClose,
  onDone,
}: {
  deciding: { kind: 'review' | 'request'; id: string; approve: boolean };
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const needsNote = !deciding.approve;

  async function submit() {
    setBusy(true);
    const res =
      deciding.kind === 'review'
        ? await rpc('attendance_review', {
            p_attendance: deciding.id,
            p_approve: deciding.approve,
            p_note: note || null,
          })
        : await rpc('attendance_decide', {
            p_request: deciding.id,
            p_approve: deciding.approve,
            p_note: note || null,
          });
    setBusy(false);
    if (res.error) setError(res.error.code);
    else onDone();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={deciding.approve ? t('console.attendance.approve') : t('console.attendance.reject')}
      closeLabel={t('console.common.cancel')}
      footer={
        <Button
          size="console"
          fullWidth
          variant={deciding.approve ? 'primary' : 'danger'}
          loading={busy}
          disabled={needsNote && note.trim().length < 3}
          onClick={submit}
        >
          {deciding.approve ? t('console.attendance.approve') : t('console.attendance.reject')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Field
          htmlFor="decision-note"
          label={
            needsNote
              ? t('console.attendance.reasonRequired')
              : t('console.attendance.noteOptional')
          }
        >
          <TextArea
            id="decision-note"
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
        {error && (
          <InlineAlert tone="danger" icon={TriangleAlert} title={t(`run.errors.${error}`)} />
        )}
      </div>
    </Dialog>
  );
}
