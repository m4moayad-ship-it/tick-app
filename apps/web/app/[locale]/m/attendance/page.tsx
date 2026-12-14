'use client';

import type { Tables } from '@tick/db-types';
import {
  accuracyAccepted,
  DEFAULT_ATTENDANCE_METHODS,
  distanceM,
  type AttendanceMethods,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Camera as CameraIcon,
  CircleCheck,
  ClipboardPen,
  Clock,
  Crosshair,
  Hourglass,
  LocateOff,
  LogIn,
  LogOut,
  MapPinOff,
  QrCode,
  RotateCw,
  Tablet,
  ShieldAlert,
  TriangleAlert,
  XCircle,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Camera, type CameraResult } from '@/components/field/camera';
import { FieldShell } from '@/components/field/field-shell';
import { QrScanDialog } from '@/components/field/qr-live';
import { OfflineNote, PendingBadge, RejectedOps, useMyOutbox } from '@/components/field/sync-bits';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, Switch, TextArea, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { useFmt, useNow } from '@/lib/format';
import { runOp } from '@/lib/offline/outbox';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Sim = 'inside' | 'outside';
type Pos = { lat: number; lng: number; accuracy: number | null; ageS: number; simulated: boolean };
type GeoState = { pos: Pos | null; error: 'denied' | 'unavailable' | null };
type AttendanceCfg = {
  grace_minutes?: number;
  max_accuracy_m?: number;
  selfie?: 'off' | 'optional' | 'required';
  methods?: Partial<AttendanceMethods>;
};
type Result = {
  late_minutes: number;
  flags: string[];
  queued?: boolean;
  verified_by?: LocalizedText;
} | null;

const M_PER_DEG = 111_320;

async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  return (await fetch(dataUrl)).blob();
}

/** الحضور (البرومبت §10.7.14): الموقع والدقة من الجهاز، والقاعدة تتحقق من السياج والتأخير والعلامات */
export default function AttendancePage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const me = session?.claims.sub ?? null;
  const siteId = session?.claims.site_id ?? null;
  const isDemo = Boolean(session?.isDemo);
  const cfg = ((session?.settings as { attendance?: AttendanceCfg } | null)?.attendance ??
    {}) as AttendanceCfg;
  const maxAccuracy = cfg.max_accuracy_m ?? 100;
  const selfieMode = cfg.selfie ?? 'off';
  // طرق التحضير: الموقع، باركود المشرف (وحده أو مع الموقع)، الجهاز المشترك
  const methods = { ...DEFAULT_ATTENDANCE_METHODS, ...cfg.methods };
  const qrOn = methods.qr !== 'off';
  // المكان يُطلب فقط إن كان التحضير بالموقع أو بالباركود مع الموقع
  const needLocation = methods.location || methods.qr === 'with_location';
  const site = useDb<Tables<'sites'>>(
    co && siteId && `site:${siteId}`,
    (db) => db.from('sites').select('*').eq('id', siteId!).single(),
    { offline: true },
  );
  const history = useDb<Tables<'attendance'>[]>(
    co && me && `attendance:${me}`,
    (db) =>
      db
        .from('attendance')
        .select('*')
        .eq('user_id', me!)
        .eq('company_id', co!)
        .order('check_in_at', { ascending: false })
        .limit(14),
    { offline: true },
  );
  const requests = useDb<Tables<'attendance_requests'>[]>(
    co && me && `att-requests:${me}`,
    (db) =>
      db
        .from('attendance_requests')
        .select('*')
        .eq('user_id', me!)
        .order('created_at', { ascending: false })
        .limit(10),
    { offline: true },
  );
  const [sim, setSim] = useState<Sim[]>(['inside']);
  const [geo, setGeo] = useState<GeoState>({ pos: null, error: null });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: TaskError; hint?: string } | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [wantSelfie, setWantSelfie] = useState(false);
  const [camera, setCamera] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [scanQr, setScanQr] = useState(false);
  const attOps = useMyOutbox().filter(
    (o) => o.scope.kind === 'attendance' && o.status === 'pending',
  );

  useEffect(() => {
    if (isDemo || !needLocation || typeof navigator === 'undefined' || !navigator.geolocation)
      return;
    const id = navigator.geolocation.watchPosition(
      (p) =>
        setGeo({
          pos: {
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            accuracy: p.coords.accuracy,
            ageS: Math.max(0, Math.round((Date.now() - p.timestamp) / 1000)),
            simulated: false,
          },
          error: null,
        }),
      (e) =>
        setGeo({ pos: null, error: e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable' }),
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [isDemo, needLocation]);

  const s = site.data;
  const cos = s?.lat != null ? Math.cos((s.lat * Math.PI) / 180) : 1;
  const simPos: Pos | null =
    isDemo && s?.lat != null && s.lng != null
      ? sim[0] === 'inside'
        ? {
            lat: s.lat + 15 / M_PER_DEG,
            lng: s.lng + 16 / (M_PER_DEG * cos),
            accuracy: 8,
            ageS: 0,
            simulated: true,
          }
        : {
            lat: s.lat + 280 / M_PER_DEG,
            lng: s.lng + 210 / (M_PER_DEG * cos),
            accuracy: 8,
            ageS: 0,
            simulated: true,
          }
      : null;
  const pos = isDemo ? simPos : geo.pos;
  const located = s?.lat != null && s.lng != null;
  // الدائرة تقريبية عند وجود حدود مضلعة؛ القاعدة هي الحكم
  const centreDistance = pos && located ? distanceM(pos.lat, pos.lng, s.lat!, s.lng!) : null;
  const inside =
    centreDistance !== null && s ? centreDistance <= s.radius_m || Boolean(s.boundary) : false;
  const accuracyOk = pos ? accuracyAccepted(pos.accuracy, maxAccuracy) : false;
  const serverOpen =
    history.data?.find(
      (a) =>
        a.check_out_at === null &&
        now.getTime() - new Date(a.check_in_at).getTime() < 16 * 3_600_000,
    ) ?? null;
  // بلا اتصال: آخر حضور أو انصراف معلّق في الجهاز يحدد الحالة حتى يصل
  const lastLocal = attOps
    .filter((o) => o.op === 'attendance_check_in' || o.op === 'attendance_check_out')
    .at(-1);
  const open: { id: string; check_in_at: string; late_minutes: number; pending: boolean } | null =
    lastLocal?.op === 'attendance_check_out'
      ? null
      : lastLocal?.op === 'attendance_check_in'
        ? { id: lastLocal.key, check_in_at: lastLocal.clientAt, late_minutes: 0, pending: true }
        : serverOpen && { ...serverOpen, pending: false };
  const needsSelfie =
    !open && (selfieMode === 'required' || (selfieMode === 'optional' && wantSelfie));

  const scale = s ? 50 / s.radius_m : 0;
  const dx = pos && located ? (pos.lng - s!.lng!) * M_PER_DEG * cos * scale : 0;
  const dy = pos && located ? -(pos.lat - s!.lat!) * M_PER_DEG * scale : 0;
  const clamp = (v: number) => Math.max(-90, Math.min(90, v));

  async function checkIn(selfie: CameraResult | null) {
    if (!pos || !co || !me) return;
    setBusy(true);
    setError(null);
    // السيلفي والحضور عبر الصندوق الصادر: بلا اتصال يُحفظان في الجهاز، ويُعلَّم الحضور للمراجعة حين يصل
    const selfiePath = selfie ? `${co}/${me}/${crypto.randomUUID()}.webp` : null;
    const res = await runOp<{ late_minutes: number; flags: string[] }>({
      user: me,
      op: 'attendance_check_in',
      args: {
        lat: pos.lat,
        lng: pos.lng,
        accuracy: pos.accuracy,
        simulated: pos.simulated,
        position_age_s: pos.ageS,
        selfie_path: selfiePath,
      },
      scope: { kind: 'attendance' },
      blobs:
        selfie && selfiePath
          ? [
              {
                bucket: 'attendance-photos',
                path: selfiePath,
                blob: await dataUrlToBlob(selfie.dataUrl),
                contentType: 'image/webp',
              },
            ]
          : [],
    });
    setBusy(false);
    if (res.error) {
      haptic('error');
      setError({ code: res.error.code, hint: res.error.fields?.distance });
    } else {
      haptic('success');
      setResult(res.queued ? { late_minutes: 0, flags: [], queued: true } : res.data);
      if (!res.queued) history.reload();
    }
  }

  // باركود المشرف: يُمسح بالكاميرا مباشرة، ويحتاج اتصالاً (الرمز يتغير كل 30 ثانية)
  async function checkInQr(token: string) {
    setError(null);
    // الباركود يُتحقق منه في القاعدة لحظة المسح ولا يُؤجَّل (صلاحيته 45 ثانية)، فبلا اتصال نقول السبب بوضوح
    if (!navigator.onLine) {
      setScanQr(false);
      haptic('error');
      setError({ code: 'qr_offline' });
      return;
    }
    const res = await rpc<{ late_minutes: number; flags: string[]; verified_by: LocalizedText }>(
      'attendance_check_in_qr',
      {
        p_token: token,
        p_lat: methods.qr === 'with_location' ? (pos?.lat ?? null) : null,
        p_lng: methods.qr === 'with_location' ? (pos?.lng ?? null) : null,
        p_accuracy: methods.qr === 'with_location' ? (pos?.accuracy ?? null) : null,
        p_position_age_s: pos?.ageS ?? 0,
      },
    );
    setScanQr(false);
    if (res.error) {
      haptic('error');
      setError({ code: res.error.code, hint: res.error.fields?.distance });
      return;
    }
    haptic('success');
    setResult(res.data);
    history.reload();
  }

  async function act() {
    if (open) {
      setBusy(true);
      setError(null);
      if (!me) return setBusy(false);
      const res = await runOp({
        user: me,
        op: 'attendance_check_out',
        args: { lat: pos?.lat ?? null, lng: pos?.lng ?? null },
        scope: { kind: 'attendance' },
      });
      setBusy(false);
      if (res.error) setError({ code: res.error.code });
      else {
        haptic('success');
        setResult(null);
        if (!res.queued) history.reload();
      }
      return;
    }
    if (needsSelfie) setCamera(true);
    else await checkIn(null);
  }

  const reviewBadge = (a: Tables<'attendance'>) => {
    if (a.review === 'pending')
      return { icon: Hourglass, cls: 'text-status-checking', text: t('attendance.review.pending') };
    if (a.review === 'rejected')
      return { icon: XCircle, cls: 'text-status-blocked', text: t('attendance.review.rejected') };
    if (a.source === 'correction')
      return { icon: ClipboardPen, cls: 'text-text-secondary', text: t('attendance.corrected') };
    return null;
  };

  return (
    <FieldShell live hero={<h1 className="pt-2 text-h1 font-bold">{t('nav.attendance')}</h1>}>
      {site.error || history.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button
              size="field"
              variant="secondary"
              icon={RotateCw}
              onClick={() => {
                site.reload();
                history.reload();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      ) : !s || !history.data ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : (
        <>
          {needLocation && (
            <Card className="overflow-hidden">
              <svg
                viewBox="0 0 200 200"
                role="img"
                aria-label={
                  centreDistance === null
                    ? t('attendance.locating')
                    : inside
                      ? t('attendance.inside')
                      : t('attendance.outside', { distance: centreDistance })
                }
                className="h-56 w-full bg-bg"
              >
                <g className="stroke-border" strokeWidth="6" strokeLinecap="round">
                  <path d="M0 60h200M0 150h200M50 0v200M150 0v200" />
                </g>
                <circle
                  cx="100"
                  cy="100"
                  r="50"
                  className="fill-primary-subtle stroke-primary"
                  strokeWidth="2"
                  strokeDasharray="5 4"
                />
                <circle cx="100" cy="100" r="5" className="fill-primary" />
                {pos && located && (
                  <>
                    {pos.accuracy !== null && (
                      <circle
                        cx={100 + clamp(dx)}
                        cy={100 + clamp(dy)}
                        r={Math.min(90, pos.accuracy * scale)}
                        className="fill-status-in-progress/10"
                      />
                    )}
                    <circle
                      cx={100 + clamp(dx)}
                      cy={100 + clamp(dy)}
                      r="14"
                      className={inside ? 'fill-status-ready/20' : 'fill-status-blocked/20'}
                    />
                    <circle
                      cx={100 + clamp(dx)}
                      cy={100 + clamp(dy)}
                      r="7"
                      className={cn(
                        'stroke-surface',
                        inside ? 'fill-status-ready' : 'fill-status-blocked',
                      )}
                      strokeWidth="3"
                    />
                  </>
                )}
              </svg>
              <div className="flex items-center gap-3 p-4">
                {!located ? (
                  <MapPinOff aria-hidden size={24} className="text-status-checking" />
                ) : centreDistance === null ? (
                  <LocateOff aria-hidden size={24} className="text-text-tertiary" />
                ) : inside ? (
                  <CircleCheck aria-hidden size={24} className="text-status-ready" />
                ) : (
                  <MapPinOff aria-hidden size={24} className="text-status-blocked" />
                )}
                <div className="flex flex-col">
                  <span
                    className={cn(
                      'text-body font-bold',
                      centreDistance === null
                        ? 'text-text'
                        : inside
                          ? 'text-status-ready'
                          : 'text-status-blocked',
                    )}
                  >
                    {!located
                      ? t('run.errors.site_location_missing')
                      : geo.error === 'denied' && !isDemo
                        ? t('attendance.locationDenied')
                        : centreDistance === null
                          ? t('attendance.locating')
                          : inside
                            ? t('attendance.inside')
                            : t('attendance.outside', { distance: fmt.number(centreDistance) })}
                  </span>
                  <span className="text-caption text-text-secondary">
                    {lt(s.name as LocalizedText, locale)}
                    {pos?.accuracy != null &&
                      !pos.simulated &&
                      ` · ${t('attendance.accuracy', { m: fmt.number(Math.round(pos.accuracy)) })}`}
                  </span>
                </div>
              </div>
            </Card>
          )}

          {pos && needLocation && !accuracyOk && !open && (
            <InlineAlert
              tone="warning"
              icon={Crosshair}
              title={t('attendance.weakAccuracy', {
                m: fmt.number(Math.round(pos.accuracy ?? 0)),
                max: maxAccuracy,
              })}
            >
              {t('attendance.weakAccuracyHint')}
            </InlineAlert>
          )}

          {!open && !methods.location && (
            <InlineAlert
              tone="info"
              icon={qrOn ? QrCode : Tablet}
              title={qrOn ? t('attendance.qr.locationOff') : t('attendance.qr.kioskOnly')}
            />
          )}
          <div className="flex flex-col items-center gap-4">
            {(open || methods.location) && (
              <button
                type="button"
                disabled={busy || (!open && (!inside || !accuracyOk))}
                onClick={act}
                className={cn(
                  'flex size-36 flex-col items-center justify-center gap-2 rounded-full text-card-title font-bold shadow-lg transition-transform duration-fast active:scale-95',
                  open ? 'bg-surface text-text ring-4 ring-primary' : 'bg-primary text-on-primary',
                  'disabled:bg-border-strong disabled:text-text-secondary disabled:shadow-none',
                )}
              >
                {open ? (
                  <LogOut aria-hidden size={36} />
                ) : needsSelfie ? (
                  <CameraIcon aria-hidden size={36} />
                ) : (
                  <LogIn aria-hidden size={36} />
                )}
                {open ? t('attendance.checkOut') : t('attendance.checkIn')}
              </button>
            )}
            {!open && qrOn && (
              <Button
                size="field"
                variant={methods.location ? 'secondary' : 'primary'}
                icon={QrCode}
                onClick={() => setScanQr(true)}
              >
                {t('attendance.qr.scan')}
              </Button>
            )}
            {result?.verified_by && (
              <p className="flex items-center gap-2 text-label font-semibold text-status-ready">
                <CircleCheck aria-hidden size={18} />
                {t('attendance.qr.success', { name: lt(result.verified_by, locale) })}
              </p>
            )}
            {open && (
              <p className="text-body font-semibold text-status-ready">
                {t('attendance.success', { time: fmt.time(open.check_in_at) })}
                {open.late_minutes > 0 && (
                  <span className="text-status-late">
                    {' '}
                    · {t('attendance.lateBy', { duration: fmt.duration(open.late_minutes) })}
                  </span>
                )}
              </p>
            )}
            {(open?.pending || lastLocal?.op === 'attendance_check_out') && <PendingBadge />}
            {!open && selfieMode === 'optional' && (
              <Switch
                icon={CameraIcon}
                checked={wantSelfie}
                onChange={setWantSelfie}
                label={t('attendance.addSelfie')}
                description={t('attendance.addSelfieHint')}
              />
            )}
            {!open && selfieMode === 'required' && (
              <p className="text-label text-text-secondary">{t('attendance.selfieRequired')}</p>
            )}
            {!open && methods.location && !inside && centreDistance !== null && (
              <p className="text-label text-text-secondary">{t('attendance.moveCloser')}</p>
            )}
          </div>

          {result && result.flags.length > 0 && (
            <InlineAlert tone="warning" icon={ShieldAlert} title={t('attendance.flaggedTitle')}>
              {t('attendance.flaggedBody')}
            </InlineAlert>
          )}
          {error && (
            <InlineAlert
              tone="danger"
              icon={TriangleAlert}
              title={
                error.code === 'outside_geofence' && error.hint
                  ? t('attendance.outside', { distance: fmt.number(Number(error.hint)) })
                  : error.code === 'low_accuracy'
                    ? t('attendance.weakAccuracy', { m: error.hint || '—', max: maxAccuracy })
                    : t(`run.errors.${error.code}`)
              }
            />
          )}
          {result?.queued && (
            <InlineAlert tone="warning" icon={ShieldAlert} title={t('attendance.offlineTitle')}>
              {t('attendance.offlineBody')}
            </InlineAlert>
          )}
          <OfflineNote stale={history.stale} />
          <RejectedOps match={(o) => o.scope.kind === 'attendance'} />

          {isDemo && (
            <Card className="flex flex-col gap-3 p-4">
              <p className="text-label font-semibold text-text-secondary">
                {t('attendance.simulate')}
              </p>
              <ChipGroup
                label={t('attendance.simulate')}
                value={sim}
                onChange={(v) => setSim(v as Sim[])}
                options={[
                  { value: 'inside', label: t('attendance.simInside') },
                  { value: 'outside', label: t('attendance.simOutside') },
                ]}
              />
            </Card>
          )}

          <section aria-labelledby="hist" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <SectionTitle id="hist">{t('attendance.history')}</SectionTitle>
              <Button
                size="field"
                variant="tertiary"
                icon={ClipboardPen}
                onClick={() => setRequestOpen(true)}
              >
                {t('attendance.requestCorrection')}
              </Button>
            </div>
            <Card className="px-4">
              <ul className="divide-y divide-border">
                {history.data.length === 0 && (
                  <li className="py-4 text-body text-text-secondary">
                    {t('attendance.noHistory')}
                  </li>
                )}
                {history.data.map((a) => {
                  const badge = reviewBadge(a);
                  return (
                    <li key={a.id} className="flex flex-col gap-1 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-body font-semibold">
                          {fmt.dateLong(a.check_in_at)}
                        </span>
                        <span className="text-label tabular-nums text-text-secondary">
                          {fmt.time(a.check_in_at)} –{' '}
                          {a.check_out_at ? fmt.time(a.check_out_at) : '…'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
                        {a.late_minutes > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-status-late">
                            <Clock aria-hidden size={14} />
                            {t('attendance.lateBy', { duration: fmt.duration(a.late_minutes) })}
                          </span>
                        )}
                        {a.early_minutes > 0 && (
                          <span className="inline-flex items-center gap-1 font-semibold text-status-checking">
                            <LogOut aria-hidden size={14} />
                            {t('attendance.earlyBy', { duration: fmt.duration(a.early_minutes) })}
                          </span>
                        )}
                        {badge && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 font-semibold',
                              badge.cls,
                            )}
                          >
                            <badge.icon aria-hidden size={14} />
                            {badge.text}
                          </span>
                        )}
                      </div>
                      {a.review === 'rejected' && a.review_note && (
                        <p className="text-caption text-text-secondary">{a.review_note}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Card>
            {(requests.data?.length ?? 0) > 0 && (
              <Card className="px-4">
                <ul className="divide-y divide-border" aria-label={t('attendance.myRequests')}>
                  {requests.data!.map((r) => (
                    <li key={r.id} className="flex flex-col gap-0.5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-label font-semibold">
                          {t(`attendance.requestKind.${r.kind as 'missed_check_in'}`)}
                        </span>
                        <span
                          className={cn(
                            'text-caption font-bold',
                            r.status === 'approved'
                              ? 'text-status-ready'
                              : r.status === 'rejected'
                                ? 'text-status-blocked'
                                : 'text-status-checking',
                          )}
                        >
                          {t(`attendance.requestStatus.${r.status as 'pending'}`)}
                        </span>
                      </div>
                      <span className="text-caption tabular-nums text-text-secondary">
                        {fmt.dateLong((r.check_in_at ?? r.check_out_at)!)} ·{' '}
                        {r.check_in_at && fmt.time(r.check_in_at)}
                        {r.check_out_at && ` – ${fmt.time(r.check_out_at)}`}
                      </span>
                      {r.decision_note && (
                        <span className="text-caption text-text-secondary">{r.decision_note}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </section>
        </>
      )}

      <Camera
        open={camera}
        facing="user"
        hint={t('attendance.selfieHint')}
        watermark={[
          fmt.dateLong(now.toISOString()) + ' · ' + fmt.time(now.toISOString()),
          s ? lt(s.name as LocalizedText, locale) : '',
        ]}
        demoFallback={isDemo}
        onClose={() => setCamera(false)}
        onUse={(r) => {
          setCamera(false);
          void checkIn(r);
        }}
      />
      {requestOpen && (
        <RequestDialog
          user={me!}
          openRecord={
            history.data?.find((a) => a.check_out_at === null && a.id !== open?.id) ?? null
          }
          onClose={() => setRequestOpen(false)}
          onSent={() => {
            setRequestOpen(false);
            requests.reload();
          }}
        />
      )}
      {scanQr && (
        <QrScanDialog
          kind="attendance"
          title={t('attendance.qr.scan')}
          hint={
            methods.qr === 'with_location'
              ? `${t('attendance.qr.scanHint')} ${t('attendance.qr.withLocation')}`
              : t('attendance.qr.scanHint')
          }
          onClose={() => setScanQr(false)}
          onToken={checkInQr}
        />
      )}
    </FieldShell>
  );
}

/** طلب تصحيح: نسيت الدخول (وقت دخول وخروج اختياري) أو نسيت الخروج لدخول قديم مفتوح */
function RequestDialog({
  user,
  openRecord,
  onClose,
  onSent,
}: {
  user: string;
  openRecord: Tables<'attendance'> | null;
  onClose: () => void;
  onSent: () => void;
}) {
  const t = useTranslations();
  const fmt = useFmt();
  const [kind, setKind] = useState<'missed_check_in' | 'missed_check_out'>(
    openRecord ? 'missed_check_out' : 'missed_check_in',
  );
  const [inAt, setInAt] = useState('');
  const [outAt, setOutAt] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const toIso = (local: string) => (local ? new Date(local).toISOString() : null);
  const valid =
    reason.trim().length >= 3 &&
    (kind === 'missed_check_in' ? Boolean(inAt) : Boolean(outAt && openRecord));

  async function send() {
    setBusy(true);
    const res = await runOp({
      user,
      op: 'attendance_request',
      args: {
        kind,
        check_in_at: kind === 'missed_check_in' ? toIso(inAt) : null,
        check_out_at: toIso(outAt),
        attendance: kind === 'missed_check_out' ? (openRecord?.id ?? null) : null,
        reason,
      },
      scope: { kind: 'attendance' },
    });
    setBusy(false);
    if (res.error) setError(res.error.code);
    else onSent();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={t('attendance.requestCorrection')}
      closeLabel={t('common.close')}
      footer={
        <Button size="field" fullWidth loading={busy} disabled={!valid} onClick={send}>
          {t('attendance.sendRequest')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <ChipGroup
          label={t('attendance.requestCorrection')}
          value={[kind]}
          onChange={([v]) => v && setKind(v as typeof kind)}
          options={[
            { value: 'missed_check_in', label: t('attendance.requestKind.missed_check_in') },
            ...(openRecord
              ? [{ value: 'missed_check_out', label: t('attendance.requestKind.missed_check_out') }]
              : []),
          ]}
        />
        {kind === 'missed_check_out' && openRecord && (
          <p className="text-label text-text-secondary">
            {t('attendance.openSince', {
              time: `${fmt.dateLong(openRecord.check_in_at)} ${fmt.time(openRecord.check_in_at)}`,
            })}
          </p>
        )}
        {kind === 'missed_check_in' && (
          <Field htmlFor="req-in" label={t('attendance.arrivedAt')}>
            <TextInput
              id="req-in"
              type="datetime-local"
              lang="en"
              value={inAt}
              onChange={(e) => setInAt(e.target.value)}
            />
          </Field>
        )}
        <Field
          htmlFor="req-out"
          label={t('attendance.leftAt')}
          hint={kind === 'missed_check_in' ? t('attendance.leftAtHint') : undefined}
        >
          <TextInput
            id="req-out"
            type="datetime-local"
            lang="en"
            value={outAt}
            onChange={(e) => setOutAt(e.target.value)}
          />
        </Field>
        <Field htmlFor="req-reason" label={t('attendance.reason')}>
          <TextArea
            id="req-reason"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t('attendance.reasonPlaceholder')}
          />
        </Field>
        {error && (
          <InlineAlert tone="danger" icon={TriangleAlert} title={t(`run.errors.${error}`)} />
        )}
      </div>
    </Dialog>
  );
}
