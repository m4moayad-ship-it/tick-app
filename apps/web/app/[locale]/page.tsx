import type { Locale } from '@tick/i18n';
import {
  BarChart3,
  Bell,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  CloudOff,
  Code2,
  FileWarning,
  HardHat,
  Languages,
  LogIn,
  MapPin,
  PackageX,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  TrainFront,
  Truck,
  UserX,
  UtensilsCrossed,
  Workflow,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { Card } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { Link } from '@/i18n/navigation';

const PROBLEMS = [
  ['materials', PackageX],
  ['equipment', Wrench],
  ['permits', FileWarning],
  ['people', UserX],
] as const satisfies ReadonlyArray<readonly [string, LucideIcon]>;
const STEPS = [
  ['templates', ClipboardCheck],
  ['schedule', CalendarClock],
  ['readiness', ShieldCheck],
  ['execute', CheckCircle2],
] as const satisfies ReadonlyArray<readonly [string, LucideIcon]>;
const SECTORS = [
  ['offices', Briefcase],
  ['software', Code2],
  ['logistics', Truck],
  ['stations', TrainFront],
  ['operations', HardHat],
  ['facilities', Sparkles],
  ['kitchens', UtensilsCrossed],
] as const satisfies ReadonlyArray<readonly [string, LucideIcon]>;
const FEATURES = [
  ['chain', Workflow],
  ['offline', CloudOff],
  ['languages', Languages],
  ['attendance', MapPin],
  ['alerts', Bell],
  ['reports', BarChart3],
] as const satisfies ReadonlyArray<readonly [string, LucideIcon]>;

function Cta({ className = '' }: { className?: string }) {
  const t = useTranslations('landing');
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      <Link
        href="/demo"
        className="inline-flex min-h-touch-primary items-center gap-2 rounded-xl bg-primary px-6 text-card-title font-bold text-on-primary shadow-md hover:bg-primary-hover"
      >
        <PlayCircle aria-hidden size={24} />
        {t('tryDemo')}
      </Link>
      <Link
        href="/login"
        className="inline-flex min-h-touch-primary items-center gap-2 rounded-xl border border-border-input bg-surface px-6 text-card-title font-semibold hover:bg-bg"
      >
        <LogIn aria-hidden size={22} className="rtl:-scale-x-100" />
        {t('signIn')}
      </Link>
    </div>
  );
}

/** الصفحة التعريفية العامة: المشكلة، الحل، كيف يعمل، القطاعات، ورابط العرض. تُرسم على الخادم بلا JavaScript خاص بها. */
export default async function LandingPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('landing');
  const ta = await getTranslations('app');
  const tl = await getTranslations('legal');
  return (
    <div className="min-h-dvh bg-bg text-text">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5">
        <span className="flex items-center gap-3">
          <LogoMark size={40} />
          <span className="font-brand text-h2 font-bold">{ta('name')}</span>
        </span>
        <LanguageSwitcher />
      </header>

      <main>
        <section
          aria-labelledby="hero"
          className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 md:grid-cols-[1.3fr_1fr] md:py-16"
        >
          <div className="flex flex-col gap-6">
            <p className="text-label font-bold text-primary">{t('eyebrow')}</p>
            <h1 id="hero" className="text-[clamp(2rem,5vw,3.5rem)] font-bold leading-tight">
              {ta('tagline')}
            </h1>
            <p className="max-w-xl text-body-lg text-text-secondary">{t('lead')}</p>
            <Cta />
            <p className="text-caption text-text-tertiary">{t('demoNote')}</p>
          </div>
          <Card className="flex items-center justify-around gap-6 p-6">
            <figure className="flex flex-col items-center gap-3 text-center">
              <ReadinessRing
                size="lg"
                states={['met', 'met', 'missing', 'met', 'pending']}
                outcome="blocked"
                label={t('ringBlocked')}
              />
              <figcaption className="text-label font-semibold text-status-blocked">
                {t('ringBlocked')}
              </figcaption>
            </figure>
            <figure className="flex flex-col items-center gap-3 text-center">
              <ReadinessRing
                size="lg"
                states={['met', 'met', 'met', 'met', 'met']}
                outcome="ready"
                label={t('ringReady')}
              />
              <figcaption className="text-label font-semibold text-status-ready">
                {t('ringReady')}
              </figcaption>
            </figure>
          </Card>
        </section>

        <section aria-labelledby="problem" className="bg-surface py-14">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4">
            <div className="flex max-w-2xl flex-col gap-3">
              <h2 id="problem" className="text-h1 font-bold">
                {t('problem.title')}
              </h2>
              <p className="text-body-lg text-text-secondary">{t('problem.body')}</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {PROBLEMS.map(([k, Icon]) => (
                <li key={k} className="flex flex-col gap-2 rounded-xl border border-border p-5">
                  <Icon aria-hidden size={28} className="text-status-blocked" />
                  <h3 className="text-card-title font-bold">{t(`problem.${k}.title`)}</h3>
                  <p className="text-label text-text-secondary">{t(`problem.${k}.body`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="how" className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-14">
          <div className="flex max-w-2xl flex-col gap-3">
            <h2 id="how" className="text-h1 font-bold">
              {t('how.title')}
            </h2>
            <p className="text-body-lg text-text-secondary">{t('how.body')}</p>
          </div>
          <ol className="grid gap-4 md:grid-cols-4">
            {STEPS.map(([k, Icon], i) => (
              <li key={k} className="flex flex-col gap-3 rounded-xl bg-surface p-5 shadow-sm">
                <span className="flex items-center gap-3">
                  <span className="inline-flex size-9 items-center justify-center rounded-full bg-primary text-label font-bold text-on-primary">
                    {i + 1}
                  </span>
                  <Icon aria-hidden size={24} className="text-primary" />
                </span>
                <h3 className="text-card-title font-bold">{t(`how.${k}.title`)}</h3>
                <p className="text-label text-text-secondary">{t(`how.${k}.body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="sectors" className="bg-surface py-14">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4">
            <h2 id="sectors" className="text-h1 font-bold">
              {t('sectors.title')}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SECTORS.map(([k, Icon]) => (
                <li key={k} className="flex flex-col gap-3 rounded-xl border border-border p-5">
                  <Icon aria-hidden size={30} className="text-primary" />
                  <h3 className="text-card-title font-bold">{t(`sectors.${k}.title`)}</h3>
                  <p className="text-label text-text-secondary">{t(`sectors.${k}.body`)}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          aria-labelledby="features"
          className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-14"
        >
          <h2 id="features" className="text-h1 font-bold">
            {t('features.title')}
          </h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([k, Icon]) => (
              <li key={k} className="flex gap-4 rounded-xl bg-surface p-5 shadow-sm">
                <Icon aria-hidden size={26} className="shrink-0 text-primary" />
                <span className="flex flex-col gap-1">
                  <h3 className="text-card-title font-bold">{t(`features.${k}.title`)}</h3>
                  <p className="text-label text-text-secondary">{t(`features.${k}.body`)}</p>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="start" className="bg-primary-subtle py-14">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4">
            <h2 id="start" className="text-h1 font-bold">
              {t('start.title')}
            </h2>
            <p className="max-w-2xl text-body-lg text-text-secondary">{t('start.body')}</p>
            <Cta />
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-8 text-caption text-text-tertiary">
        <span>{t('footer')}</span>
        <span className="flex flex-wrap gap-4">
          <Link href="/privacy" className="underline">
            {tl('privacyLink')}
          </Link>
          <Link href="/terms" className="underline">
            {tl('termsLink')}
          </Link>
          <Link href="/login" className="underline">
            {t('signIn')}
          </Link>
        </span>
      </footer>
    </div>
  );
}
