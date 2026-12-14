'use client';

import {
  BREAK_MAX_MINUTES,
  BREAK_MIN_MINUTES,
  breakMinutesValid,
  CONFIRM_METHODS,
  pinProblem,
  RETURN_CONFIRM_MODES,
  type ConfirmMethod,
  type ReturnConfirmMode,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  Ban,
  BellRing,
  Check,
  Coffee,
  KeyRound,
  Lock,
  QrCode,
  Save,
  ShieldCheck,
  Tablet,
  Trash2,
  TriangleAlert,
  Undo2,
  Users,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { FieldError, useFieldCall } from '@/components/field/board';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, Switch, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { signOut } from '@/lib/auth/actions';
import { useFmt } from '@/lib/format';
import { KIOSK_TOKEN_KEY } from '@/lib/kiosk';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type KioskRow = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
  locked_until: string | null;
};
type PinRow = { user: string; name: LocalizedText; has_pin: boolean; locked: boolean };

/** الأجهزة المشتركة ورموز الموظفين. */
export function KiosksTab({ site }: { site: string }) {
  const t = useTranslations('fieldOps.kiosks');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const kiosks = useDb<KioskRow[]>(
    `kiosks:${site}`,
    (db) =>
      db
        .from('kiosks')
        .select('id, name, lat, lng, created_at, last_seen_at, revoked_at, locked_until')
        .eq('site_id', site)
        .order('created_at', { ascending: false }) as never,
  );
  const pins = useDb<PinRow[]>(
    `pins:${site}`,
    (db) => db.rpc('pin_status', { p_site: site }) as never,
  );
  const { err, call } = useFieldCall(() => {
    kiosks.reload();
    pins.reload();
  });
  const [pinFor, setPinFor] = useState<PinRow | null>(null);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <FieldError code={err} />
        <Activate site={site} />
        <SectionTitle count={kiosks.data?.filter((k) => !k.revoked_at).length}>
          {t('list')}
        </SectionTitle>
        {!kiosks.data ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : kiosks.data.length === 0 ? (
          <p className="text-body text-text-secondary">{t('none')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {kiosks.data.map((k) => (
              <Card as="li" key={k.id} className="flex flex-wrap items-center gap-3 p-3">
                <Tablet
                  aria-hidden
                  size={20}
                  className={k.revoked_at ? 'text-text-tertiary' : 'text-primary'}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-label font-bold">{k.name}</span>
                  <span className="block text-caption text-text-secondary">
                    {k.revoked_at
                      ? t('revoked')
                      : k.last_seen_at
                        ? t('lastSeen', { time: fmt.ago(k.last_seen_at, new Date()) })
                        : t('never')}
                  </span>
                  {!k.revoked_at && k.locked_until && new Date(k.locked_until) > new Date() && (
                    <span className="flex items-center gap-1 text-caption font-semibold text-status-blocked">
                      <Lock aria-hidden size={14} />{' '}
                      {t('locked', { time: fmt.time(k.locked_until) })}
                    </span>
                  )}
                </span>
                {!k.revoked_at && (
                  <Button
                    size="compact"
                    variant="ghost"
                    icon={Ban}
                    onClick={() => call('kiosk_revoke', { p_id: k.id })}
                  >
                    {t('revoke')}
                  </Button>
                )}
              </Card>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <SectionTitle>{t('pins')}</SectionTitle>
        {!pins.data ? (
          <Skeleton className="h-48 rounded-xl" />
        ) : (
          <Card as="div" className="p-3">
            <ul className="divide-y divide-border">
              {pins.data.map((p) => (
                <li key={p.user} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 text-label font-semibold">
                    {lt(p.name, locale)}
                  </span>
                  <span
                    className={
                      p.locked
                        ? 'flex items-center gap-1 text-caption font-bold text-status-blocked'
                        : p.has_pin
                          ? 'flex items-center gap-1 text-caption font-bold text-status-ready'
                          : 'flex items-center gap-1 text-caption font-bold text-text-tertiary'
                    }
                  >
                    {p.locked ? (
                      <Lock aria-hidden size={14} />
                    ) : p.has_pin ? (
                      <Check aria-hidden size={14} />
                    ) : (
                      <KeyRound aria-hidden size={14} />
                    )}
                    {p.locked ? t('pinLocked') : p.has_pin ? t('hasPin') : t('noPin')}
                  </span>
                  <Button
                    size="compact"
                    variant="secondary"
                    icon={KeyRound}
                    onClick={() => setPinFor(p)}
                  >
                    {t('resetPin')}
                  </Button>
                  {p.has_pin && (
                    <Button
                      size="compact"
                      variant="ghost"
                      icon={Trash2}
                      onClick={() => call('pin_reset_for', { p_user: p.user, p_pin: null })}
                    >
                      {t('clearPin')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
        <BreakSettings />
      </div>
      {pinFor && <PinDialog row={pinFor} call={call} onClose={() => setPinFor(null)} />}
    </div>
  );
}

function PinDialog({
  row,
  call,
  onClose,
}: {
  row: PinRow;
  call: (fn: string, a: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useTranslations('fieldOps.kiosks');
  const tp = useTranslations('field.pin');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const [pin, setPin] = useState('');
  const problem = pinProblem(pin);
  return (
    <Dialog
      open
      onClose={onClose}
      title={`${t('resetPin')} · ${lt(row.name, locale)}`}
      closeLabel={tc('close')}
      footer={
        <Button
          fullWidth
          icon={Check}
          disabled={problem !== null}
          onClick={async () => {
            if (await call('pin_reset_for', { p_user: row.user, p_pin: pin })) onClose();
          }}
        >
          {tp('save')}
        </Button>
      }
    >
      <div className="p-4">
        <Field
          label={t('newPin')}
          htmlFor="reset-pin"
          error={pin.length === 4 && problem ? tp(problem) : undefined}
        >
          <TextInput
            id="reset-pin"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            lang="en"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </Field>
      </div>
    </Dialog>
  );
}

/** تفعيل هذا الجهاز ككشك: يأخذ مكانه الآن، ثم يُسجَّل خروج المدير ويتحول لشاشة الأسماء. */
function Activate({ site }: { site: string }) {
  const t = useTranslations('fieldOps.kiosks');
  const te = useTranslations('run.errors');
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [state, setState] = useState<'idle' | 'locating' | 'saving' | 'denied'>('idle');
  const [err, setErr] = useState<TaskError | null>(null);

  const create = async (lat: number | null, lng: number | null) => {
    setState('saving');
    const res = await rpc<{ id: string; token: string }>('kiosk_create', {
      p_site: site,
      p_name: name,
      p_lat: lat,
      p_lng: lng,
    });
    if (res.error || !res.data) {
      setErr(res.error?.code ?? 'failed');
      setState('idle');
      return;
    }
    // الرمز يبقى في هذا الجهاز فقط، ولا يُحفظ في القاعدة إلا بصمته
    localStorage.setItem(KIOSK_TOKEN_KEY, res.data.token);
    await signOut().catch(() => undefined);
    router.replace('/kiosk');
  };

  const start = () => {
    setErr(null);
    setState('locating');
    if (!navigator.geolocation) return void create(null, null);
    navigator.geolocation.getCurrentPosition(
      (p) =>
        void create(Number(p.coords.latitude.toFixed(6)), Number(p.coords.longitude.toFixed(6))),
      () => setState('denied'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  };

  return (
    <Card className="flex flex-col gap-3 p-4">
      <p className="flex items-center gap-2 text-label font-bold">
        <Tablet aria-hidden size={20} /> {t('activate')}
      </p>
      <p className="text-body text-text-secondary">{t('body')}</p>
      {!open ? (
        <div>
          <Button size="console" icon={Tablet} onClick={() => setOpen(true)}>
            {t('activate')}
          </Button>
        </div>
      ) : (
        <>
          <Field label={t('name')} htmlFor={`${id}-n`}>
            <TextInput
              id={`${id}-n`}
              value={name}
              maxLength={60}
              placeholder={t('namePh')}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <p className="text-caption text-text-secondary">{t('locationHint')}</p>
          <InlineAlert tone="warning" icon={TriangleAlert} title={t('activateConfirm')} />
          {state === 'denied' && (
            <InlineAlert tone="danger" icon={TriangleAlert} title={t('locationDenied')} />
          )}
          {err && <InlineAlert tone="danger" icon={TriangleAlert} title={te(err)} />}
          <div className="flex flex-wrap gap-2">
            <Button
              size="console"
              icon={Check}
              loading={state === 'locating' || state === 'saving'}
              disabled={name.trim().length < 2}
              onClick={start}
            >
              {state === 'locating' ? t('locating') : t('confirm')}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

type FieldCfg = {
  break_minutes?: number;
  break_enabled?: boolean;
  return_confirm?: ReturnConfirmMode;
  confirm_by?: ConfirmMethod;
};

/** إعدادات الاستراحة: المدة، المفتاح، ومن يؤكد الرجوع وكيف. */
function BreakSettings() {
  const t = useTranslations('fieldOps.settings');
  const settings = useDb<{ field: FieldCfg | null }>(
    'company-field-settings',
    (db) => db.from('company_settings').select('field').single() as never,
  );
  const [draft, setDraft] = useState<FieldCfg>({});
  const [saved, setSaved] = useState(false);
  const { err, call } = useFieldCall(settings.reload);
  const cur = {
    break_minutes: 60,
    break_enabled: true,
    return_confirm: 'none' as ReturnConfirmMode,
    confirm_by: 'tap' as ConfirmMethod,
    ...(settings.data?.field ?? {}),
    ...draft,
  };
  const edit = (p: FieldCfg) => {
    setSaved(false);
    setDraft((d) => ({ ...d, ...p }));
  };
  return (
    <Card className="flex flex-col gap-4 p-4">
      <SectionTitle>{t('title')}</SectionTitle>
      <FieldError code={err} />
      <Switch
        checked={cur.break_enabled}
        onChange={(v) => edit({ break_enabled: v })}
        icon={Coffee}
        label={t('breakEnabled')}
        description={t('breakEnabledHint')}
      />
      {cur.break_enabled && (
        <>
          <div className="w-40">
            <Field label={t('break')} htmlFor="break-min" hint={t('breakHint')}>
              <TextInput
                id="break-min"
                type="number"
                lang="en"
                min={BREAK_MIN_MINUTES}
                max={BREAK_MAX_MINUTES}
                value={cur.break_minutes}
                onChange={(e) => edit({ break_minutes: Number(e.target.value) })}
              />
            </Field>
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-label font-semibold">{t('returnConfirm')}</p>
            <ChipGroup
              label={t('returnConfirm')}
              options={RETURN_CONFIRM_MODES.map((m) => ({
                value: m,
                label: t(`returnModes.${m}`),
                icon: m === 'none' ? Undo2 : m === 'supervisor' ? ShieldCheck : Users,
              }))}
              value={[cur.return_confirm]}
              onChange={(v) => v[0] && edit({ return_confirm: v[0] })}
            />
          </div>
          {cur.return_confirm !== 'none' && (
            <div className="flex flex-col gap-2">
              <p className="text-label font-semibold">{t('confirmBy')}</p>
              <ChipGroup
                label={t('confirmBy')}
                options={CONFIRM_METHODS.map((m) => ({
                  value: m,
                  label: t(`confirmMethods.${m}`),
                  icon: m === 'tap' ? BellRing : QrCode,
                }))}
                value={[cur.confirm_by]}
                onChange={(v) => v[0] && edit({ confirm_by: v[0] })}
              />
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="console"
          icon={Save}
          disabled={!breakMinutesValid(cur.break_minutes)}
          onClick={async () => {
            if (
              await call('field_settings_set', {
                p_break_minutes: cur.break_minutes,
                p_break_enabled: cur.break_enabled,
                p_return_confirm: cur.return_confirm,
                p_confirm_by: cur.confirm_by,
              })
            ) {
              setDraft({});
              setSaved(true);
            }
          }}
        >
          {t('save')}
        </Button>
        <p role="status" className="text-label font-semibold text-status-ready">
          {saved && t('saved')}
        </p>
      </div>
    </Card>
  );
}
