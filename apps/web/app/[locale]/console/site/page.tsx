'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  AlertTriangle,
  ArrowDown,
  Bell,
  Check,
  Hexagon,
  LocateFixed,
  MapPinPlus,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { CustomFieldsForm } from '@/components/console/custom-fields-form';
import { SiteMap } from '@/components/field/site-map';
import { useSession } from '@/components/session-provider';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, Switch, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText, type Role } from '@/demo/types';
import { cn } from '@/lib/cn';
import { supabaseBrowser } from '@/lib/supabase/client';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

const NOTIFY: Role[] = ['supervisor', 'branch_manager', 'owner'];

type Step = { after_minutes: number; notify: Role };
type Draft = {
  radius: number;
  lat: number | null;
  lng: number | null;
  precheck: string;
  steps: Step[];
  from: string;
  to: string;
};
type Corner = { lat: number; lng: number };
const KINDS = ['kitchen', 'camp', 'station', 'depot', 'office', 'other'] as const;

function draftOf(s: Tables<'sites'>): Draft {
  return {
    radius: s.radius_m,
    lat: s.lat,
    lng: s.lng,
    precheck: s.precheck_at.slice(0, 5),
    steps: (s.escalation as Step[]) ?? [],
    from: s.active_from ?? '',
    to: s.active_to ?? '',
  };
}

/** إعدادات الموقع (البرومبت §10.8.9) على قاعدة البيانات: السياج، الفحص المسبق، سلم التصعيد. */
export default function SiteSettingsPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const { session } = useSession();
  const companyId = session?.company?.id ?? null;
  const sites = useDb<Tables<'sites'>[]>(companyId && `sites:${companyId}`, (db) =>
    db.from('sites').select('*').eq('company_id', companyId!).order('created_at'),
  );
  const can = useDb<boolean>(companyId && `can-settings:${companyId}`, (db) =>
    db.rpc('i_can', { perm: 'settings.manage' }),
  );
  const departments = useDb<Tables<'departments'>[]>(
    companyId && `departments:${companyId}`,
    (db) => db.from('departments').select('*').eq('company_id', companyId!).order('created_at'),
  );
  const siteFields = useDb<Tables<'custom_field_defs'>[]>(
    companyId && `fields-site:${companyId}`,
    (db) =>
      db
        .from('custom_field_defs')
        .select('*')
        .eq('company_id', companyId!)
        .eq('entity', 'site')
        .order('created_at'),
  );
  const [deptName, setDeptName] = useState({ ar: '', en: '' });
  const [siteId, setSiteId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [creating, setCreating] = useState(false);
  const [fenceMode, setFenceMode] = useState<Record<string, 'circle' | 'boundary'>>({});
  const [corners, setCorners] = useState<Record<string, Corner[]>>({});
  const [corner, setCorner] = useState({ lat: '', lng: '' });
  const [boundaryState, setBoundaryState] = useState<'idle' | 'saving' | 'saved' | TaskError>(
    'idle',
  );
  const currentId =
    sites.data?.find((s) => s.id === (siteId ?? session?.claims.site_id))?.id ??
    sites.data?.[0]?.id ??
    null;
  const boundary = useDb<Corner[] | null>(
    currentId && `site-boundary:${currentId}`,
    (db) => db.rpc('site_boundary_points', { p_site: currentId! }) as never,
  );

  if (!sites.data) return <Skeleton className="h-96 rounded-lg" />;
  const site = sites.data.find((s) => s.id === currentId);
  if (!site) return null;
  const d = drafts[site.id] ?? draftOf(site);
  const savedCorners = boundary.data ?? [];
  const cs = corners[site.id] ?? savedCorners;
  const mode = fenceMode[site.id] ?? (savedCorners.length ? 'boundary' : 'circle');
  const cornersDirty = JSON.stringify(cs) !== JSON.stringify(savedCorners);
  const setCs = (next: Corner[]) => {
    setCorners({ ...corners, [site.id]: next });
    setBoundaryState('idle');
  };
  const saveBoundary = async (points: Corner[]) => {
    setBoundaryState('saving');
    const res = await rpc('site_set_boundary', { p_site: site.id, p_points: points });
    if (res.error) return setBoundaryState(res.error.code);
    await Promise.all([boundary.reload(), sites.reload()]);
    const next = { ...corners };
    delete next[site.id];
    setCorners(next);
    const nd = { ...drafts };
    delete nd[site.id];
    setDrafts(nd);
    setBoundaryState('saved');
  };
  const addMyCorner = () =>
    navigator.geolocation?.getCurrentPosition(
      (p) =>
        setCs([
          ...cs,
          { lat: Number(p.coords.latitude.toFixed(6)), lng: Number(p.coords.longitude.toFixed(6)) },
        ]),
      undefined,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15_000 },
    );
  const set = (patch: Partial<Draft>) => {
    setDrafts({ ...drafts, [site.id]: { ...d, ...patch } });
    setState('idle');
  };
  const readOnly = !can.data;
  const hasPoint = d.lat !== null && d.lng !== null;
  const stepsValid = d.steps.every(
    (s, i) => s.after_minutes >= 5 && (i === 0 || s.after_minutes > d.steps[i - 1]!.after_minutes),
  );
  const windowValid = !d.from || !d.to || d.to >= d.from;
  // الخريطة الحقيقية: تبدأ من المكان المحفوظ، أو أول ركن، أو النقطة الجديدة
  const mapCenter =
    site.lat !== null && site.lng !== null
      ? { lat: site.lat, lng: site.lng }
      : (cs[0] ?? (hasPoint ? { lat: d.lat!, lng: d.lng! } : null));
  const showBoundary = mode === 'boundary' && cs.length > 0 && site.lat !== null;

  const save = async () => {
    setState('saving');
    const { error } = await supabaseBrowser()
      .from('sites')
      .update({
        radius_m: d.radius,
        lat: d.lat,
        lng: d.lng,
        precheck_at: d.precheck,
        escalation: d.steps,
        active_from: d.from || null,
        active_to: d.to || null,
      })
      .eq('id', site.id);
    if (error) return setState('error');
    await sites.reload();
    const next = { ...drafts };
    delete next[site.id];
    setDrafts(next);
    setState('saved');
  };

  return (
    <>
      <PageHeader
        title={t('console.nav.site')}
        description={t('console.site.description')}
        actions={
          !readOnly && (
            <>
              <Button
                size="console"
                variant="secondary"
                icon={Plus}
                onClick={() => setCreating(true)}
              >
                {t('console.site.newSite')}
              </Button>
              <Button
                size="console"
                icon={state === 'saved' ? Check : Save}
                disabled={!stepsValid || !windowValid || state === 'saving'}
                onClick={save}
              >
                {state === 'saved' ? t('console.common.saved') : t('console.common.save')}
              </Button>
            </>
          )
        }
      />
      {state === 'error' && (
        <InlineAlert tone="danger" icon={AlertTriangle} title={t('console.site.saveError')} />
      )}
      <label className="sr-only" htmlFor="site-pick">
        {t('console.site.site')}
      </label>
      <select
        id="site-pick"
        value={site.id}
        onChange={(e) => {
          setSiteId(e.target.value);
          setState('idle');
        }}
        className="min-h-touch-console w-fit rounded-lg border border-border-input bg-surface px-3 text-label font-semibold"
      >
        {sites.data.map((s) => (
          <option key={s.id} value={s.id}>
            {lt(s.name as LocalizedText, locale)}
          </option>
        ))}
      </select>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card as="section" aria-labelledby="fence" className="flex flex-col gap-4 p-5">
          <SectionTitle id="fence">{t('console.site.geofence')}</SectionTitle>
          <ChipGroup
            label={t('console.site.fenceMode')}
            value={[mode]}
            onChange={(v) => setFenceMode({ ...fenceMode, [site.id]: v[0]! })}
            options={[
              { value: 'circle', label: t('console.site.modeCircle') },
              { value: 'boundary', label: t('console.site.modeBoundary'), icon: Hexagon },
            ]}
          />
          <p className="text-label text-text-secondary">
            {mode === 'boundary'
              ? t('console.site.boundaryHint')
              : hasPoint
                ? t('console.site.geofenceHint')
                : t('console.site.noPoint')}
          </p>
          <SiteMap
            key={site.id}
            center={mode === 'circle' && hasPoint ? { lat: d.lat!, lng: d.lng! } : mapCenter}
            radiusM={mode === 'circle' && hasPoint ? d.radius : null}
            boundary={mode === 'boundary' && !cornersDirty ? cs : undefined}
            draft={
              mode === 'boundary'
                ? { corners: cornersDirty ? cs : [] }
                : { point: hasPoint ? { lat: d.lat!, lng: d.lng! } : null }
            }
            onPick={
              readOnly
                ? undefined
                : (p) => {
                    const at = { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) };
                    if (mode === 'boundary') setCs([...cs, at]);
                    else set(at);
                  }
            }
            label={
              showBoundary
                ? t('console.site.boundaryA11y', { count: cs.length })
                : t('console.site.mapA11y', { radius: d.radius })
            }
          />
          {mode === 'boundary' && (
            <div className="flex flex-col gap-3">
              <ol className="flex flex-col divide-y divide-border rounded-lg border border-border">
                {cs.length === 0 && (
                  <li className="p-3 text-label text-text-secondary">
                    {t('console.site.noCorners')}
                  </li>
                )}
                {cs.map((c, i) => (
                  <li key={i} className="flex items-center gap-3 px-3 py-2 text-label">
                    <span className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-caption font-bold text-text-on-primary">
                      {i + 1}
                    </span>
                    <span dir="ltr" className="flex-1 tabular-nums text-text-secondary">
                      {c.lat.toFixed(6)}, {c.lng.toFixed(6)}
                    </span>
                    {!readOnly && (
                      <IconButton
                        size="compact"
                        icon={Trash2}
                        label={t('console.site.removeCorner', { n: i + 1 })}
                        onClick={() => setCs(cs.filter((_, j) => j !== i))}
                      />
                    )}
                  </li>
                ))}
              </ol>
              {!readOnly && (
                <>
                  <Button
                    size="console"
                    variant="tertiary"
                    icon={MapPinPlus}
                    className="self-start"
                    onClick={addMyCorner}
                  >
                    {t('console.site.addMyCorner')}
                  </Button>
                  <form
                    className="grid grid-cols-[1fr_1fr_auto] items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const lat = Number(corner.lat);
                      const lng = Number(corner.lng);
                      if (!corner.lat || !corner.lng || Math.abs(lat) > 90 || Math.abs(lng) > 180)
                        return;
                      setCs([...cs, { lat, lng }]);
                      setCorner({ lat: '', lng: '' });
                    }}
                  >
                    <Field htmlFor="corner-lat" label={t('console.site.lat')}>
                      <TextInput
                        id="corner-lat"
                        type="number"
                        lang="en"
                        dir="ltr"
                        step="0.000001"
                        value={corner.lat}
                        onChange={(e) => setCorner({ ...corner, lat: e.target.value })}
                      />
                    </Field>
                    <Field htmlFor="corner-lng" label={t('console.site.lng')}>
                      <TextInput
                        id="corner-lng"
                        type="number"
                        lang="en"
                        dir="ltr"
                        step="0.000001"
                        value={corner.lng}
                        onChange={(e) => setCorner({ ...corner, lng: e.target.value })}
                      />
                    </Field>
                    <IconButton
                      type="submit"
                      size="console"
                      icon={Plus}
                      label={t('console.site.addCorner')}
                      disabled={!corner.lat || !corner.lng}
                    />
                  </form>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="console"
                      icon={boundaryState === 'saved' && !cornersDirty ? Check : Save}
                      loading={boundaryState === 'saving'}
                      disabled={cs.length < 3 || !cornersDirty}
                      onClick={() => saveBoundary(cs)}
                    >
                      {boundaryState === 'saved' && !cornersDirty
                        ? t('console.common.saved')
                        : t('console.site.saveBoundary')}
                    </Button>
                    {savedCorners.length > 0 && (
                      <Button
                        size="console"
                        variant="ghost"
                        icon={Trash2}
                        onClick={() => saveBoundary([])}
                      >
                        {t('console.site.clearBoundary')}
                      </Button>
                    )}
                  </div>
                  {boundaryState !== 'idle' &&
                    boundaryState !== 'saving' &&
                    boundaryState !== 'saved' && (
                      <InlineAlert
                        tone="danger"
                        icon={AlertTriangle}
                        title={t(`run.errors.${boundaryState}`)}
                      />
                    )}
                </>
              )}
            </div>
          )}
          {mode === 'circle' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field htmlFor="lat" label={t('console.site.lat')}>
                  <TextInput
                    id="lat"
                    type="number"
                    lang="en"
                    dir="ltr"
                    step="0.00001"
                    disabled={readOnly}
                    value={d.lat ?? ''}
                    onChange={(e) =>
                      set({ lat: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </Field>
                <Field htmlFor="lng" label={t('console.site.lng')}>
                  <TextInput
                    id="lng"
                    type="number"
                    lang="en"
                    dir="ltr"
                    step="0.00001"
                    disabled={readOnly}
                    value={d.lng ?? ''}
                    onChange={(e) =>
                      set({ lng: e.target.value === '' ? null : Number(e.target.value) })
                    }
                  />
                </Field>
              </div>
              {!readOnly && (
                <Button
                  size="console"
                  variant="tertiary"
                  icon={LocateFixed}
                  className="self-start"
                  onClick={() =>
                    navigator.geolocation?.getCurrentPosition((p) =>
                      set({
                        lat: Number(p.coords.latitude.toFixed(6)),
                        lng: Number(p.coords.longitude.toFixed(6)),
                      }),
                    )
                  }
                >
                  {t('console.site.useMyLocation')}
                </Button>
              )}
              <Field htmlFor="radius" label={t('console.site.radius', { radius: d.radius })}>
                <input
                  id="radius"
                  type="range"
                  min={50}
                  max={300}
                  step={10}
                  disabled={readOnly}
                  value={d.radius}
                  onChange={(e) => set({ radius: Number(e.target.value) })}
                  className="w-full accent-primary"
                />
              </Field>
            </>
          )}
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <Switch
              checked={Boolean(d.from || d.to)}
              disabled={readOnly}
              onChange={(on) =>
                set(
                  on
                    ? { from: d.from || new Date().toISOString().slice(0, 10), to: d.to }
                    : { from: '', to: '' },
                )
              }
              label={t('console.site.temporaryLabel')}
              description={t('console.site.temporary')}
            />
            {(d.from || d.to) && (
              <div className="grid grid-cols-2 gap-3">
                <Field htmlFor="active-from" label={t('console.site.activeFrom')}>
                  <TextInput
                    id="active-from"
                    type="date"
                    lang="en"
                    disabled={readOnly}
                    value={d.from}
                    onChange={(e) => set({ from: e.target.value })}
                  />
                </Field>
                <Field htmlFor="active-to" label={t('console.site.activeTo')}>
                  <TextInput
                    id="active-to"
                    type="date"
                    lang="en"
                    disabled={readOnly}
                    value={d.to}
                    min={d.from || undefined}
                    onChange={(e) => set({ to: e.target.value })}
                  />
                </Field>
              </div>
            )}
            {!windowValid && (
              <p className="text-label text-status-blocked">{t('console.site.windowInvalid')}</p>
            )}
          </div>
        </Card>

        <Card as="section" aria-labelledby="esc" className="flex flex-col gap-4 p-5">
          <SectionTitle id="esc">{t('console.site.escalation')}</SectionTitle>
          <p className="text-label text-text-secondary">{t('console.site.escalationHint')}</p>
          <ol className="flex flex-col gap-2">
            {d.steps.map((s, i) => (
              <li key={i} className="flex flex-col items-center gap-2">
                {i > 0 && <ArrowDown aria-hidden size={18} className="text-text-tertiary" />}
                <div className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-border p-3">
                  <Bell
                    aria-hidden
                    size={18}
                    className={cn(
                      i === d.steps.length - 1 ? 'text-status-blocked' : 'text-status-checking',
                    )}
                  />
                  <label className="text-label" htmlFor={`esc-min-${i}`}>
                    {t('console.site.after')}
                  </label>
                  <TextInput
                    id={`esc-min-${i}`}
                    type="number"
                    lang="en"
                    min={5}
                    disabled={readOnly}
                    value={s.after_minutes}
                    onChange={(e) =>
                      set({
                        steps: d.steps.map((x, j) =>
                          j === i ? { ...x, after_minutes: Number(e.target.value) } : x,
                        ),
                      })
                    }
                    className="w-24"
                  />
                  <span className="text-label">{t('console.site.minutesNotify')}</span>
                  <label className="sr-only" htmlFor={`esc-role-${i}`}>
                    {t('console.people.role')}
                  </label>
                  <select
                    id={`esc-role-${i}`}
                    value={s.notify}
                    disabled={readOnly}
                    onChange={(e) =>
                      set({
                        steps: d.steps.map((x, j) =>
                          j === i ? { ...x, notify: e.target.value as Role } : x,
                        ),
                      })
                    }
                    className="min-h-touch-console rounded-lg border border-border-input bg-surface px-2 text-label"
                  >
                    {NOTIFY.map((r) => (
                      <option key={r} value={r}>
                        {t(`roles.${r}`)}
                      </option>
                    ))}
                  </select>
                  {!readOnly && (
                    <IconButton
                      size="compact"
                      icon={Trash2}
                      label={t('console.site.removeStep')}
                      onClick={() => set({ steps: d.steps.filter((_, j) => j !== i) })}
                      className="ms-auto"
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!stepsValid && (
            <p className="text-label text-status-blocked">{t('console.site.stepsInvalid')}</p>
          )}
          {!readOnly && d.steps.length < 6 && (
            <Button
              size="console"
              variant="tertiary"
              icon={Plus}
              onClick={() =>
                set({
                  steps: [
                    ...d.steps,
                    { after_minutes: (d.steps.at(-1)?.after_minutes ?? 0) + 30, notify: 'owner' },
                  ],
                })
              }
            >
              {t('console.site.addStep')}
            </Button>
          )}
          <div className="border-t border-border pt-4">
            <Field
              htmlFor="precheck"
              label={t('console.site.precheck')}
              hint={t('console.site.precheckHint')}
            >
              <TextInput
                id="precheck"
                type="time"
                lang="en"
                disabled={readOnly}
                value={d.precheck}
                onChange={(e) => set({ precheck: e.target.value })}
                className="w-40"
              />
            </Field>
          </div>
        </Card>

        <Card as="section" aria-labelledby="depts" className="flex flex-col gap-3 p-5">
          <SectionTitle id="depts">{t('console.site.departments')}</SectionTitle>
          <p className="text-label text-text-secondary">{t('console.site.departmentsHint')}</p>
          <ul className="divide-y divide-border">
            {departments.data?.filter((x) => x.site_id === site.id).length === 0 && (
              <li className="py-2 text-label text-text-secondary">
                {t('console.site.noDepartments')}
              </li>
            )}
            {departments.data
              ?.filter((x) => x.site_id === site.id)
              .map((x) => (
                <li key={x.id} className="flex items-center gap-3 py-2 text-label">
                  <span className="flex-1 font-semibold">
                    {lt(x.name as LocalizedText, locale)}
                  </span>
                  {!readOnly && (
                    <IconButton
                      size="compact"
                      icon={Trash2}
                      label={t('console.site.removeDepartment', {
                        name: lt(x.name as LocalizedText, locale),
                      })}
                      onClick={async () => {
                        const { error } = await supabaseBrowser()
                          .from('departments')
                          .delete()
                          .eq('id', x.id);
                        if (!error) departments.reload();
                      }}
                    />
                  )}
                </li>
              ))}
          </ul>
          {!readOnly && (
            <form
              className="grid gap-2 border-t border-border pt-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              onSubmit={async (e) => {
                e.preventDefault();
                const ar = deptName.ar.trim();
                if (!ar) return;
                const { error } = await supabaseBrowser()
                  .from('departments')
                  .insert({
                    company_id: site.company_id,
                    site_id: site.id,
                    name: { ar, en: deptName.en.trim() || ar },
                  });
                if (!error) {
                  setDeptName({ ar: '', en: '' });
                  departments.reload();
                }
              }}
            >
              <Field htmlFor="dept-ar" label={t('console.company.nameAr')}>
                <TextInput
                  id="dept-ar"
                  dir="rtl"
                  value={deptName.ar}
                  onChange={(e) => setDeptName({ ...deptName, ar: e.target.value })}
                />
              </Field>
              <Field htmlFor="dept-en" label={t('console.company.nameEn')}>
                <TextInput
                  id="dept-en"
                  dir="ltr"
                  value={deptName.en}
                  onChange={(e) => setDeptName({ ...deptName, en: e.target.value })}
                />
              </Field>
              <Button
                type="submit"
                size="console"
                variant="tertiary"
                icon={Plus}
                disabled={!deptName.ar.trim()}
              >
                {t('console.site.addDepartment')}
              </Button>
            </form>
          )}
        </Card>

        <Card as="section" aria-labelledby="site-fields" className="flex flex-col gap-3 p-5">
          <SectionTitle id="site-fields">{t('console.customFields.title')}</SectionTitle>
          <CustomFieldsForm
            key={site.id}
            id={`site-${site.id}`}
            defs={siteFields.data ?? []}
            values={(site.custom as Record<string, string | number | null>) ?? {}}
            readOnly={readOnly}
            onSave={async (custom) => {
              const { error } = await supabaseBrowser()
                .from('sites')
                .update({ custom })
                .eq('id', site.id);
              if (error) return false;
              sites.reload();
              return true;
            }}
          />
        </Card>
      </div>
      {creating && (
        <NewSiteDialog
          companyId={site.company_id}
          onClose={() => setCreating(false)}
          onCreated={async (id) => {
            setCreating(false);
            await sites.reload();
            setSiteId(id);
          }}
        />
      )}
    </>
  );
}

function NewSiteDialog({
  companyId,
  onClose,
  onCreated,
}: {
  companyId: string;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations();
  const [name, setName] = useState({ ar: '', en: '' });
  const [kind, setKind] = useState<(typeof KINDS)[number]>('other');
  const [temporary, setTemporary] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const valid = name.ar.trim().length > 0 && (!temporary || (from && to && to >= from));

  async function submit() {
    setBusy(true);
    const ar = name.ar.trim();
    const { data, error } = await supabaseBrowser()
      .from('sites')
      .insert({
        company_id: companyId,
        name: { ar, en: name.en.trim() || ar },
        kind,
        active_from: temporary ? from : null,
        active_to: temporary ? to : null,
      })
      .select('id')
      .single();
    setBusy(false);
    if (error || !data) return setFailed(true);
    onCreated(data.id);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('console.site.newSite')}
      closeLabel={t('console.common.cancel')}
      footer={
        <Button
          size="console"
          fullWidth
          icon={Plus}
          loading={busy}
          disabled={!valid}
          onClick={submit}
        >
          {t('console.site.createSite')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="ns-ar" label={t('console.company.nameAr')}>
          <TextInput
            id="ns-ar"
            dir="rtl"
            value={name.ar}
            onChange={(e) => setName({ ...name, ar: e.target.value })}
          />
        </Field>
        <Field htmlFor="ns-en" label={t('console.company.nameEn')}>
          <TextInput
            id="ns-en"
            dir="ltr"
            value={name.en}
            onChange={(e) => setName({ ...name, en: e.target.value })}
          />
        </Field>
        <ChipGroup
          label={t('console.site.kind')}
          value={[kind]}
          onChange={(v) => setKind(v[0]!)}
          options={KINDS.map((k) => ({ value: k, label: t(`console.site.kinds.${k}`) }))}
        />
        <Switch
          checked={temporary}
          onChange={setTemporary}
          label={t('console.site.temporaryLabel')}
          description={t('console.site.temporary')}
        />
        {temporary && (
          <div className="grid grid-cols-2 gap-3">
            <Field htmlFor="ns-from" label={t('console.site.activeFrom')}>
              <TextInput
                id="ns-from"
                type="date"
                lang="en"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field htmlFor="ns-to" label={t('console.site.activeTo')}>
              <TextInput
                id="ns-to"
                type="date"
                lang="en"
                value={to}
                min={from || undefined}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
        )}
        <p className="text-label text-text-secondary">{t('console.site.newSiteHint')}</p>
        {failed && (
          <InlineAlert tone="danger" icon={AlertTriangle} title={t('console.site.saveError')} />
        )}
      </div>
    </Dialog>
  );
}
