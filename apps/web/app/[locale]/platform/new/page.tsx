'use client';

import {
  BUSINESS_DEFAULTS,
  BUSINESS_TYPES,
  COMPANY_RULES,
  DEFAULT_WORK_HOURS,
  companyProblem,
  isOvernight,
  type BusinessType,
  type CompanyProblem,
  type PackChoice,
  type SiteKind,
  type WorkHours,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  ArrowLeft,
  Briefcase,
  Building,
  ChefHat,
  Code,
  HardHat,
  MoonStar,
  PartyPopper,
  Plus,
  Sparkles,
  TrainFront,
  Trash2,
  Truck,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { Button, IconButton } from '@/components/ui/button';
import { ChipGroup, Field, TextArea, TextInput } from '@/components/ui/forms';
import { Illustration } from '@/components/illustrations';
import { InviteManager } from '@/components/platform/invite-manager';
import { Card, StateMessage } from '@/components/ui/primitives';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { refreshCompanySession } from '@/lib/onboarding';
import { installPack } from '@/lib/packs-actions';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

const ICONS: Record<BusinessType, LucideIcon> = {
  general: Briefcase,
  offices: Building,
  software: Code,
  field: HardHat,
  logistics: Truck,
  stations: TrainFront,
  kitchens: ChefHat,
};
const SITE_KINDS: SiteKind[] = ['office', 'depot', 'station', 'kitchen', 'camp', 'other'];
const STEPS = ['about', 'sites', 'hours', 'templates'] as const;
type Step = (typeof STEPS)[number] | 'done';
const STEP_PROBLEM: Partial<Record<CompanyProblem, Step>> = {
  name: 'about',
  sites: 'sites',
  hours: 'hours',
};

/**
 * معالج "شركة جديدة" في لوحة مسؤول المنصة: الاسم ونوع النشاط وحد المقاعد من العقد، المواقع، الدوام،
 * ثم القوالب الجاهزة أو البداية الفارغة، وأخيراً دعوة مدير الشركة. الإنشاء في عملية واحدة على الخادم (create_company).
 */
export default function CompanyWizardPage() {
  const t = useTranslations('wizard');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = { seats: useId(), name: useId(), welcome: useId(), start: useId(), end: useId() };
  const [step, setStep] = useState<Step>('about');
  const [name, setName] = useState('');
  const [type, setType] = useState<BusinessType>('general');
  const [sites, setSites] = useState<Array<{ name: string; kind: SiteKind }>>([
    { name: '', kind: 'other' },
  ]);
  const [hours, setHours] = useState<WorkHours>(DEFAULT_WORK_HOURS);
  const [pack, setPack] = useState<PackChoice>('blank');
  const [welcome, setWelcome] = useState('');
  const [problem, setProblem] = useState<CompanyProblem | 'seats' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const [installed, setInstalled] = useState<number | null>(null);
  const [seats, setSeats] = useState('');
  const [companyId, setCompanyId] = useState<string | null>(null);
  const admin = useDb<boolean>('platform-admin', (db) => db.rpc('i_am_platform_admin'));

  const suggested = BUSINESS_DEFAULTS[type].pack;
  const index = STEPS.indexOf(step as (typeof STEPS)[number]);
  // أسماء الأيام من المتصفح بلغة الشخص (الأحد = 0)
  const dayNames = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return [0, 1, 2, 3, 4, 5, 6].map((d) => f.format(new Date(Date.UTC(2026, 10, 15 + d))));
  }, [locale]);

  const chooseType = (b: BusinessType) => {
    setType(b);
    setPack(BUSINESS_DEFAULTS[b].pack);
    setSites((s) =>
      s.map((x, i) => (i === 0 && !x.name ? { ...x, kind: BUSINESS_DEFAULTS[b].siteKind } : x)),
    );
  };

  const forward = () => {
    const p = companyProblem({ name, businessType: type, sites, hours });
    const blocking = p && STEPS.indexOf(STEP_PROBLEM[p] as (typeof STEPS)[number]) <= index;
    if (blocking) return setProblem(p);
    setProblem(null);
    setStep(STEPS[index + 1]!);
  };

  const create = async () => {
    const p = companyProblem({ name, businessType: type, sites, hours });
    if (p) {
      setProblem(p);
      return setStep(STEP_PROBLEM[p]!);
    }
    if (seats !== '' && !(Number(seats) >= 1 && Number.isInteger(Number(seats)))) {
      setProblem('seats');
      return setStep('about');
    }
    setBusy(true);
    const db = supabaseBrowser();
    const { data: id, error } = await db.rpc('create_company', {
      p_name: name,
      p_business_type: type,
      p_sites: sites.map((s) => ({ name: s.name.trim(), kind: s.kind })),
      p_work_hours: hours as never,
      p_seat_limit: seats === '' ? undefined : Number(seats),
      p_pack: pack,
      p_welcome: welcome,
    });
    if (error || !id) {
      setBusy(false);
      return setProblem('failed');
    }
    setCompanyId(id);
    if (pack !== 'blank') {
      // القوالب تُثبّت داخل الشركة: زيارة إعداد (إذن الإعداد 7 أيام، مسجّلة في سجل الشركة) ثم خروج
      await db.rpc('platform_enter_company', { p_company: id, p_reason: t('setupReason') });
      await refreshCompanySession();
      const res = await installPack(pack);
      setInstalled(res.installed);
      await db.rpc('platform_leave');
      await refreshCompanySession();
    }
    setBusy(false);
    setStep('done');
  };

  const err = (k: CompanyProblem) => (problem === k ? t(`errors.${k}`) : undefined);

  if (admin.data === false)
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
        <StateMessage illustration={<Illustration name="error" />} title={t('notAllowed')} />
      </div>
    );

  if (step === 'done' && companyId)
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <PartyPopper aria-hidden size={56} className="text-primary" />
          <h1 className="text-h1 font-bold">{t('doneTitle', { name: name.trim() })}</h1>
          <p className="text-body-lg text-text-secondary">
            {installed ? t('doneBodyPack', { count: installed }) : t('doneBody')}
          </p>
        </div>
        <Card className="flex flex-col gap-3 p-4">
          <h2 className="inline-flex items-center gap-2 text-h3 font-bold">
            <UserPlus aria-hidden size={22} className="text-primary" />
            {t('inviteManager')}
          </h2>
          <InviteManager companyId={companyId} />
        </Card>
        <Button
          variant="secondary"
          size="field"
          fullWidth
          onClick={() => router.replace(`/platform/companies/${companyId}`)}
        >
          {t('backToPlatform')}
        </Button>
      </div>
    );

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/platform"
          className="inline-flex min-h-touch-min items-center rounded-xl px-2 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          {t('cancel')}
        </Link>
        <p className="text-label font-semibold text-text-secondary">
          {t('step', { current: index + 1, total: STEPS.length })}
        </p>
      </div>
      <ol aria-hidden className="flex gap-2">
        {STEPS.map((s, n) => (
          <li
            key={s}
            className={cn(
              'h-2 flex-1 rounded-full',
              n <= index ? 'bg-primary' : 'bg-border-strong',
            )}
          />
        ))}
      </ol>
      <div className="flex flex-col gap-1">
        <h1 className="text-h1 font-bold">{t(`${step as (typeof STEPS)[number]}.title`)}</h1>
        <p className="text-body-lg text-text-secondary">
          {t(`${step as (typeof STEPS)[number]}.body`)}
        </p>
      </div>

      <form
        className="flex flex-1 flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (step === 'templates') void create();
          else forward();
        }}
      >
        {step === 'about' && (
          <>
            <Field htmlFor={ids.name} label={t('about.name')} error={err('name')}>
              <TextInput
                id={ids.name}
                value={name}
                maxLength={COMPANY_RULES.nameMax}
                autoComplete="organization"
                aria-invalid={problem === 'name' || undefined}
                aria-describedby={problem === 'name' ? `${ids.name}-error` : undefined}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </Field>
            <Field
              htmlFor={ids.seats}
              label={t('about.seats')}
              hint={t('about.seatsHint')}
              error={problem === 'seats' ? t('errors.seats') : undefined}
            >
              <TextInput
                id={ids.seats}
                type="number"
                min={1}
                inputMode="numeric"
                value={seats}
                aria-describedby={problem === 'seats' ? `${ids.seats}-error` : `${ids.seats}-hint`}
                onChange={(e) => setSeats(e.target.value)}
              />
            </Field>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-label font-semibold">{t('about.type')}</legend>
              <div className="grid grid-cols-2 gap-2">
                {BUSINESS_TYPES.map((b) => {
                  const Icon = ICONS[b];
                  const on = type === b;
                  return (
                    <button
                      key={b}
                      type="button"
                      aria-pressed={on}
                      onClick={() => chooseType(b)}
                      className={cn(
                        'flex min-h-touch-min items-center gap-2 rounded-xl border p-3 text-start text-label font-semibold transition-colors duration-fast',
                        on
                          ? 'border-primary bg-primary-subtle text-primary'
                          : 'border-border bg-surface hover:border-border-input',
                      )}
                    >
                      <Icon aria-hidden size={22} className="shrink-0" />
                      {t(`types.${b}`)}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </>
        )}

        {step === 'sites' && (
          <>
            <ul className="flex flex-col gap-3">
              {sites.map((s, i) => (
                <li key={i}>
                  <Card className="flex flex-col gap-3 p-3">
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Field
                          htmlFor={`${ids.name}-site-${i}`}
                          label={t('sites.name', { n: i + 1 })}
                        >
                          <TextInput
                            id={`${ids.name}-site-${i}`}
                            value={s.name}
                            maxLength={80}
                            placeholder={t('sites.placeholder')}
                            onChange={(e) =>
                              setSites(
                                sites.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                              )
                            }
                          />
                        </Field>
                      </div>
                      {sites.length > 1 && (
                        <IconButton
                          icon={Trash2}
                          label={t('sites.remove', { n: i + 1 })}
                          onClick={() => setSites(sites.filter((_, j) => j !== i))}
                        />
                      )}
                    </div>
                    <ChipGroup<SiteKind>
                      label={t('sites.kind')}
                      value={[s.kind]}
                      onChange={(v) =>
                        setSites(
                          sites.map((x, j) => (j === i ? { ...x, kind: v[0] ?? 'other' } : x)),
                        )
                      }
                      options={SITE_KINDS.map((k) => ({ value: k, label: t(`siteKinds.${k}`) }))}
                    />
                  </Card>
                </li>
              ))}
            </ul>
            {problem === 'sites' && (
              <p role="alert" className="text-label font-semibold text-status-blocked">
                {t('errors.sites')}
              </p>
            )}
            {sites.length < COMPANY_RULES.sitesMax && (
              <Button
                variant="tertiary"
                size="field"
                icon={Plus}
                onClick={() =>
                  setSites([...sites, { name: '', kind: BUSINESS_DEFAULTS[type].siteKind }])
                }
              >
                {t('sites.add')}
              </Button>
            )}
            <p className="text-caption text-text-secondary">{t('sites.later')}</p>
          </>
        )}

        {step === 'hours' && (
          <>
            <div className="flex flex-col gap-2">
              <span className="text-label font-semibold">{t('hours.days')}</span>
              <ChipGroup<string>
                multiple
                label={t('hours.days')}
                value={hours.days.map(String)}
                onChange={(v) => setHours({ ...hours, days: v.map(Number).sort() })}
                options={dayNames.map((d, i) => ({ value: String(i), label: d }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field htmlFor={ids.start} label={t('hours.start')}>
                <TextInput
                  id={ids.start}
                  type="time"
                  value={hours.start}
                  onChange={(e) => setHours({ ...hours, start: e.target.value })}
                  required
                />
              </Field>
              <Field htmlFor={ids.end} label={t('hours.end')}>
                <TextInput
                  id={ids.end}
                  type="time"
                  value={hours.end}
                  onChange={(e) => setHours({ ...hours, end: e.target.value })}
                  required
                />
              </Field>
            </div>
            {isOvernight(hours) && (
              <p className="inline-flex items-center gap-2 text-label text-text-secondary">
                <MoonStar aria-hidden size={20} className="shrink-0" />
                {t('hours.overnight')}
              </p>
            )}
            {problem === 'hours' && (
              <p role="alert" className="text-label font-semibold text-status-blocked">
                {t('errors.hours')}
              </p>
            )}
          </>
        )}

        {step === 'templates' && (
          <>
            <div
              className="flex flex-col gap-2"
              role="radiogroup"
              aria-label={t('templates.title')}
            >
              {(suggested === 'blank'
                ? (['blank'] as PackChoice[])
                : [suggested, 'blank' as PackChoice]
              ).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={pack === p}
                  onClick={() => setPack(p)}
                  className={cn(
                    'flex items-start gap-3 rounded-xl border p-4 text-start transition-colors duration-fast',
                    pack === p ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                  )}
                >
                  <Sparkles aria-hidden size={24} className="mt-0.5 shrink-0 text-primary" />
                  <span className="flex flex-col gap-1">
                    <span className="text-label font-semibold">{t(`templates.${p}.title`)}</span>
                    <span className="text-caption text-text-secondary">
                      {t(`templates.${p}.body`)}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <Field
              htmlFor={ids.welcome}
              label={t('templates.welcome')}
              hint={t('templates.welcomeHint')}
            >
              <TextArea
                id={ids.welcome}
                value={welcome}
                maxLength={1500}
                rows={4}
                aria-describedby={`${ids.welcome}-hint`}
                onChange={(e) => setWelcome(e.target.value)}
              />
            </Field>
            {problem === 'failed' && (
              <p role="alert" className="text-label font-semibold text-status-blocked">
                {t('errors.failed')}
              </p>
            )}
          </>
        )}

        <div className="mt-auto flex gap-3 pt-2">
          {index > 0 && (
            <Button variant="secondary" size="field" onClick={() => setStep(STEPS[index - 1]!)}>
              {t('back')}
            </Button>
          )}
          <Button
            type="submit"
            size="field"
            fullWidth
            loading={busy}
            iconEnd={step === 'templates' ? undefined : ArrowLeft}
            flipIconEnd
          >
            {step === 'templates' ? t('create') : t('next')}
          </Button>
        </div>
      </form>
    </div>
  );
}
