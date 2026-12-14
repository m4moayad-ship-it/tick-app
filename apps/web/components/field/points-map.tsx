'use client';

import { pointCoverage } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Archive,
  Check,
  LogIn,
  LogOut,
  MapPin,
  MapPinOff,
  Pencil,
  Plus,
  ShieldCheck,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FieldError, useFieldCall } from '@/components/field/board';
import { SiteMap, type LatLng, type MapMarker } from '@/components/field/site-map';
import { COVERAGE_LOOK, CoverageBadge } from '@/components/field/staff-state';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { personName, useBoard, useFieldLive, type BoardPoint, type FieldMap } from '@/lib/field';
import { useFmt } from '@/lib/format';
import { useDb } from '@/lib/use-db';

type SiteGeo = {
  id: string;
  name: LocalizedText;
  lat: number | null;
  lng: number | null;
  radius_m: number;
};

export function useSiteGeo(site: string) {
  const row = useDb<SiteGeo>(
    `site-geo:${site}`,
    (db) =>
      db.from('sites').select('id, name, lat, lng, radius_m').eq('id', site).single() as never,
  );
  const boundary = useDb<LatLng[]>(
    `site-boundary:${site}`,
    (db) => db.rpc('site_boundary_points', { p_site: site }) as never,
  );
  const s = row.data;
  return {
    site: s,
    center: s && s.lat !== null && s.lng !== null ? { lat: s.lat, lng: s.lng } : null,
    boundary: boundary.data ?? [],
  };
}

/** نقاط العمل: الاسم والحد الأدنى ومكانها على الخريطة الحقيقية. */
export function PointsTab({ site }: { site: string }) {
  const t = useTranslations('fieldOps.points');
  const tm = useTranslations('fieldOps.map');
  const locale = useLocale() as Locale;
  const board = useBoard(site, null);
  const geo = useSiteGeo(site);
  const { err, call } = useFieldCall(board.reload);
  const [edit, setEdit] = useState<BoardPoint | 'new' | null>(null);
  const points = board.data?.points ?? [];
  const markers: MapMarker[] = points
    .filter((p) => p.lat !== null && p.lng !== null)
    .map((p) => ({
      id: p.id,
      at: { lat: p.lat!, lng: p.lng! },
      label: lt(p.name, locale),
      icon: 'point',
      tone: 'primary',
    }));
  if (!board.data) return <Skeleton className="h-96 rounded-xl" />;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,28rem)]">
      <div className="flex flex-col gap-3">
        <FieldError code={err} />
        <SectionTitle
          count={points.length}
          action={
            <Button size="console" icon={Plus} onClick={() => setEdit('new')}>
              {t('add')}
            </Button>
          }
        >
          {tm('points')}
        </SectionTitle>
        {edit && (
          <PointEditor
            key={edit === 'new' ? 'new' : edit.id}
            site={site}
            point={edit === 'new' ? null : edit}
            center={geo.center}
            radius={geo.site?.radius_m ?? null}
            boundary={geo.boundary}
            call={call}
            onDone={() => setEdit(null)}
          />
        )}
        {points.length === 0 ? (
          <p className="text-body text-text-secondary">{t('empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {points.map((p) => (
              <Card as="li" key={p.id} className="flex flex-wrap items-center gap-3 p-3">
                {p.lat !== null ? (
                  <MapPin aria-hidden size={20} className="text-primary" />
                ) : (
                  <MapPinOff aria-hidden size={20} className="text-text-tertiary" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block text-label font-bold">{lt(p.name, locale)}</span>
                  <span className="block text-caption text-text-secondary">
                    {t('minLabel', { n: p.min_staff })} ·{' '}
                    {p.lat !== null ? t('hasLocation') : t('noLocation')}
                  </span>
                </span>
                <Button size="compact" variant="secondary" icon={Pencil} onClick={() => setEdit(p)}>
                  {t('edit')}
                </Button>
                <Button
                  size="compact"
                  variant="ghost"
                  icon={Archive}
                  onClick={() => call('point_archive', { p_id: p.id })}
                >
                  {t('archive')}
                </Button>
              </Card>
            ))}
          </ul>
        )}
      </div>
      {!edit && (
        <SiteMap
          center={geo.center}
          radiusM={geo.site?.radius_m}
          boundary={geo.boundary}
          markers={markers}
          label={tm('a11y', { site: geo.site ? lt(geo.site.name, locale) : '' })}
        />
      )}
    </div>
  );
}

function PointEditor({
  site,
  point,
  center,
  radius,
  boundary,
  call,
  onDone,
}: {
  site: string;
  point: BoardPoint | null;
  center: LatLng | null;
  radius: number | null;
  boundary: LatLng[];
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
  onDone: () => void;
}) {
  const t = useTranslations('fieldOps.points');
  const tm = useTranslations('fieldOps.map');
  const id = useId();
  const [ar, setAr] = useState(point?.name.ar ?? '');
  const [en, setEn] = useState(point?.name.en ?? '');
  const [min, setMin] = useState(point?.min_staff ?? 1);
  const [at, setAt] = useState<LatLng | null>(
    point && point.lat !== null && point.lng !== null ? { lat: point.lat, lng: point.lng } : null,
  );
  const [busy, setBusy] = useState(false);
  return (
    <Card className="flex flex-col gap-3 p-4 ring-2 ring-primary">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('name')} htmlFor={`${id}-ar`}>
          <TextInput
            id={`${id}-ar`}
            value={ar}
            maxLength={60}
            onChange={(e) => setAr(e.target.value)}
          />
        </Field>
        <Field label={t('nameEn')} htmlFor={`${id}-en`}>
          <TextInput
            id={`${id}-en`}
            lang="en"
            dir="ltr"
            value={en}
            maxLength={60}
            onChange={(e) => setEn(e.target.value)}
          />
        </Field>
        <Field label={t('min')} htmlFor={`${id}-min`}>
          <TextInput
            id={`${id}-min`}
            type="number"
            lang="en"
            min={1}
            max={50}
            value={min}
            onChange={(e) => setMin(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
          />
        </Field>
      </div>
      <p className="text-label font-semibold">{t('location')}</p>
      <p className="text-caption text-text-secondary">{t('pickOnMap')}</p>
      <SiteMap
        center={center}
        radiusM={radius}
        boundary={boundary}
        draft={{ point: at }}
        onPick={(p) => setAt({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) })}
        label={tm('title')}
      >
        <p className="text-caption text-text-secondary" lang="en" dir="ltr">
          {at ? `${at.lat}, ${at.lng}` : t('noLocation')}
        </p>
      </SiteMap>
      <div className="flex flex-wrap gap-2">
        <Button
          size="console"
          icon={Check}
          loading={busy}
          disabled={ar.trim().length < 2}
          onClick={async () => {
            setBusy(true);
            const ok = await call('point_save', {
              p_id: point?.id ?? null,
              p_site: site,
              p_name: en.trim() ? { ar: ar.trim(), en: en.trim() } : { ar: ar.trim() },
              p_min_staff: min,
              p_lat: at?.lat ?? null,
              p_lng: at?.lng ?? null,
            });
            setBusy(false);
            if (ok) onDone();
          }}
        >
          {t('save')}
        </Button>
        {at && (
          <Button size="console" variant="secondary" icon={MapPinOff} onClick={() => setAt(null)}>
            {t('clearLocation')}
          </Button>
        )}
        <Button size="console" variant="ghost" icon={X} onClick={onDone}>
          {t('cancel')}
        </Button>
      </div>
    </Card>
  );
}

/** الخريطة: حدود الموقع، النقاط ومن فيها الآن، ومواقع الحضور والانصراف فقط. */
export function MapTab({ site, day }: { site: string; day: string }) {
  const t = useTranslations('fieldOps.map');
  const tf = useTranslations('fieldOps');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const map = useDb<FieldMap>(
    `field-map:${site}:${day}`,
    (db) => db.rpc('field_map', { p_site: site, p_day: day }) as never,
  );
  useFieldLive(map.reload, ['staff_status', 'point_assignments', 'attendance']);
  const m = map.data;
  if (!m) return <Skeleton className="h-96 rounded-xl" />;
  const L = (x: LocalizedText) => lt(x, locale);
  const center =
    m.site.lat !== null && m.site.lng !== null ? { lat: m.site.lat, lng: m.site.lng } : null;
  const markers: MapMarker[] = [];
  for (const p of m.points) {
    if (p.lat === null || p.lng === null) continue;
    const cov = pointCoverage(p.people, p.min_staff);
    const here = p.people.filter(
      (x) => x.active_now && (x.state === 'on_duty' || x.state === 'temp'),
    );
    markers.push({
      id: `p-${p.id}`,
      at: { lat: p.lat, lng: p.lng },
      label: `${L(p.name)} · ${tf(`coverage.${cov.coverage}`)} ${here.length}/${p.min_staff}`,
      icon: 'point',
      tone: COVERAGE_LOOK[cov.coverage].tone,
    });
  }
  for (const a of m.attendance) {
    const first = L(a.name).split(' ')[0] ?? '';
    if (a.in.lat !== null && a.in.lng !== null)
      markers.push({
        id: `in-${a.id}`,
        at: { lat: a.in.lat, lng: a.in.lng },
        label: `${first} ${fmt.time(a.in.at)}`,
        icon: a.in.outside ? 'outside' : 'in',
        tone: a.in.outside ? 'blocked' : 'ready',
      });
    if (a.out && a.out.lat !== null && a.out.lng !== null) {
      markers.push({
        id: `out-${a.id}`,
        at: { lat: a.out.lat, lng: a.out.lng },
        label: `${first} ${fmt.time(a.out.at)}`,
        icon: a.out.outside ? 'outside' : 'out',
        tone: a.out.outside ? 'blocked' : 'neutral',
      });
    }
  }
  const where = (outside: boolean, dist: number | null) =>
    outside ? t('outside', { m: dist ?? 0 }) : t('inside');
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-caption text-text-secondary">
        <ShieldCheck aria-hidden size={16} /> {t('privacy')}
      </p>
      <Legend />
      <SiteMap
        center={center}
        radiusM={m.site.radius_m}
        boundary={m.boundary}
        markers={markers}
        label={t('a11y', { site: L(m.site.name) })}
      >
        <div className="flex flex-col gap-4 pt-2">
          <h3 className="text-label font-bold">{t('textAlt')}</h3>
          <p className="text-body">
            <span className="font-semibold">{t('boundary')}: </span>
            {m.boundary.length >= 3
              ? t('boundaryCorners', { n: m.boundary.length })
              : t('circle', { m: m.site.radius_m })}
          </p>
          {m.shifts_on && (
            <section className="flex flex-col gap-2">
              <h4 className="text-label font-bold">{t('points')}</h4>
              <ul className="flex flex-col gap-1">
                {m.points.map((p) => {
                  const cov = pointCoverage(p.people, p.min_staff);
                  const names = p.people
                    .filter((x) => x.active_now)
                    .map((x) => `${personName(x.name, L)} (${tf(`kind.${x.kind}`)})`)
                    .join('، ');
                  return (
                    <li key={p.id} className="flex flex-wrap items-center gap-2 text-body">
                      <CoverageBadge coverage={cov.coverage} size="sm" />
                      {t('pointLine', { point: L(p.name), names: names || tf('nobody') })}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {m.attendance_on && (
            <section className="flex flex-col gap-2">
              <h4 className="text-label font-bold">{t('records')}</h4>
              {m.attendance.length === 0 ? (
                <p className="text-body text-text-secondary">{t('empty')}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {m.attendance.map((a) => (
                    <li key={a.id} className="flex flex-col text-body">
                      <span
                        className={cn(
                          'flex items-center gap-2',
                          a.in.outside && 'text-status-blocked',
                        )}
                      >
                        {a.in.outside ? (
                          <TriangleAlert aria-hidden size={16} />
                        ) : (
                          <LogIn aria-hidden size={16} />
                        )}
                        {t('checkIn', { name: L(a.name), time: fmt.time(a.in.at) })} —{' '}
                        {a.in.lat === null
                          ? t('qrNoLocation')
                          : where(a.in.outside, a.in.distance_m)}
                        {a.source === 'kiosk' && ` · ${t('kiosk')}`}
                        {a.source === 'qr' && a.in.lat !== null && ` · ${t('qr')}`}
                      </span>
                      {a.out && (
                        <span
                          className={cn(
                            'flex items-center gap-2',
                            a.out.outside && 'text-status-blocked',
                          )}
                        >
                          {a.out.outside ? (
                            <TriangleAlert aria-hidden size={16} />
                          ) : (
                            <LogOut aria-hidden size={16} />
                          )}
                          {t('checkOut', { name: L(a.name), time: fmt.time(a.out.at) })}
                          {a.out.lat !== null && <> — {where(a.out.outside, a.out.distance_m)}</>}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </SiteMap>
    </div>
  );
}

function Legend() {
  const t = useTranslations('fieldOps.map');
  const items = [
    { key: 'point', icon: MapPin, cls: 'bg-primary text-on-primary' },
    { key: 'in', icon: LogIn, cls: 'bg-status-ready text-on-primary' },
    { key: 'out', icon: LogOut, cls: 'bg-surface text-text ring-1 ring-border-strong' },
    { key: 'outside', icon: TriangleAlert, cls: 'bg-status-blocked text-on-primary' },
  ] as const;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t('title')}>
      {items.map(({ key, icon: Icon, cls }) => (
        <li
          key={key}
          className={cn(
            'flex items-center gap-1 rounded-full px-2 py-1 text-caption font-bold',
            cls,
          )}
        >
          <Icon aria-hidden size={14} /> {t(`legend.${key}`)}
        </li>
      ))}
    </ul>
  );
}
