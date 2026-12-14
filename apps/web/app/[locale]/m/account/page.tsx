'use client';

import { LOCALES, LOCALE_META, type Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  Building2,
  Pencil,
  Bell,
  BellRing,
  Camera,
  CheckCircle2,
  Contrast,
  FileBadge,
  Languages,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  SunMoon,
  Type,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState } from 'react';
import { AccountCommsLinks } from '@/components/comms/links';
import { MyData } from '@/components/field/my-data';
import { NotificationSettings } from '@/components/field/notification-settings';
import { PasswordSettings } from '@/components/field/password-settings';
import { FieldShell, HOME_BY_ROLE } from '@/components/field/field-shell';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { ChipGroup, Switch } from '@/components/ui/forms';
import { Avatar, Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import type { LocalizedText, Role } from '@/demo/types';
import { lt } from '@/demo/types';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { signOut, switchMembership } from '@/lib/auth/actions';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { setPreferences, usePreferences, type FontScale, type ThemePref } from '@/lib/preferences';
import { useAvatarUrl } from '@/lib/onboarding';
import { supabaseBrowser } from '@/lib/supabase/client';

type ConsentKind = 'data_processing' | 'notifications' | 'camera' | 'location';
const CONSENTS: Array<[ConsentKind, typeof Bell]> = [
  ['data_processing', ShieldCheck],
  ['notifications', Bell],
  ['camera', Camera],
  ['location', MapPin],
];

/** حسابي (البرومبت §10.7.15) — بيانات حقيقية من Supabase. */
export default function AccountPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const { session, reload } = useSession();
  const prefs = usePreferences();
  const fmt = useFmt();
  const now = useNow();
  const router = useRouter();
  const pathname = usePathname();
  const [consents, setConsents] = useState<Tables<'consents'>[] | null>(null);
  const [devices, setDevices] = useState<Tables<'devices'>[] | null>(null);
  const [documents, setDocuments] = useState<Tables<'person_documents'>[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    const db = supabaseBrowser();
    const [c, d, docs] = await Promise.all([
      db.from('consents').select('*').order('recorded_at', { ascending: false }),
      db
        .from('devices')
        .select('*')
        .is('revoked_at', null)
        .order('last_seen_at', { ascending: false }),
      db.from('person_documents').select('*').eq('user_id', session.profile.id).order('expires_at'),
    ]);
    setConsents(c.data ?? []);
    setDevices(d.data ?? []);
    setDocuments(docs.data ?? []);
  }, [session]);

  useEffect(() => {
    const id = setTimeout(load, 0);
    return () => clearTimeout(id);
  }, [load]);

  // التفضيلات تُطبّق فوراً على الجهاز وتُحفظ في الحساب (البرومبت §7)
  const savePrefs = (patch: Parameters<typeof setPreferences>[0]) => {
    setPreferences(patch);
    if (!session) return;
    const next = { ...prefs, ...patch };
    void supabaseBrowser()
      .from('user_preferences')
      .upsert({
        user_id: session.profile.id,
        active_membership_id: session.claims.membership_id ?? null,
        theme: next.theme,
        high_contrast: next.highContrast,
        font_scale: next.fontScale,
        urgent_sound: next.urgentSound,
        updated_at: new Date().toISOString(),
      })
      // البنّاء لا يُرسل إلا عند then/await
      .then(() => undefined);
  };

  const active = session?.memberships.find((m) => m.id === session.claims.membership_id);
  const avatarUrl = useAvatarUrl(session?.profile.avatar_path);
  const latest = (kind: ConsentKind) => consents?.find((c) => c.kind === kind);

  return (
    <FieldShell live hero={<h1 className="pt-2 text-h1 font-bold">{t('nav.account')}</h1>}>
      {!session ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : (
        <Card className="flex items-center gap-4 p-4">
          <Avatar
            name={lt(session.profile.full_name as LocalizedText, locale)}
            size={64}
            src={avatarUrl}
          />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-h2 font-bold">
              {lt(session.profile.full_name as LocalizedText, locale)}
            </span>
            {active && (
              <>
                <span className="text-label text-text-secondary">
                  {lt(active.roles.name as LocalizedText, locale)}
                  {active.title && ` · ${lt(active.title as LocalizedText, locale)}`}
                </span>
                <span className="inline-flex items-center gap-1 text-caption text-text-secondary">
                  <MapPin aria-hidden size={14} />
                  {lt(active.sites.name as LocalizedText, locale)} ·{' '}
                  {lt(active.companies.name as LocalizedText, locale)}
                </span>
              </>
            )}
          </div>
          {!session.isDemo && (
            <Link
              href="/start/profile?edit=1"
              className="inline-flex min-h-touch-min shrink-0 items-center gap-2 rounded-xl px-3 text-label font-semibold text-primary hover:bg-primary-subtle"
            >
              <Pencil aria-hidden size={18} />
              {t('account.editProfile')}
            </Link>
          )}
        </Card>
      )}

      {session && <AccountCommsLinks />}

      {session && !session.isDemo && (
        <Link
          href="/start"
          className="inline-flex min-h-touch-min items-center justify-center gap-2 rounded-xl border border-border-input bg-surface text-label font-semibold"
        >
          <Building2 aria-hidden size={20} />
          {t('account.joinOrCreate')}
        </Link>
      )}

      {session && session.memberships.length > 1 && (
        <section aria-labelledby="switch" className="flex flex-col gap-3">
          <SectionTitle id="switch">{t('account.switchTitle')}</SectionTitle>
          <Card className="divide-y divide-border px-4">
            {session.memberships.map((m) => {
              const isActive = m.id === session.claims.membership_id;
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={isActive || busy !== null}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={async () => {
                    setBusy(m.id);
                    const res = await switchMembership(m.id);
                    setBusy(null);
                    if (res.ok) {
                      await reload();
                      router.replace(HOME_BY_ROLE[(res.session.role ?? 'worker') as Role] ?? '/m');
                    }
                  }}
                  className="flex min-h-touch-primary w-full items-center gap-3 text-start disabled:cursor-default"
                >
                  <span className="flex flex-1 flex-col">
                    <span className="text-body font-semibold">
                      {lt(m.roles.name as LocalizedText, locale)}
                    </span>
                    <span className="text-caption text-text-secondary">
                      {lt(m.sites.name as LocalizedText, locale)} ·{' '}
                      {lt(m.companies.name as LocalizedText, locale)}
                    </span>
                  </span>
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 text-label font-semibold text-status-ready">
                      <CheckCircle2 aria-hidden size={18} />
                      {t('account.active')}
                    </span>
                  ) : (
                    busy === m.id && (
                      <RefreshCw
                        aria-hidden
                        size={18}
                        className="animate-spin text-text-secondary motion-reduce:animate-none"
                      />
                    )
                  )}
                </button>
              );
            })}
          </Card>
        </section>
      )}

      {session?.isDemo && (
        <Link
          href="/demo"
          className="inline-flex min-h-touch-min items-center justify-center gap-2 rounded-xl border border-border-input bg-surface text-label font-semibold"
        >
          <RefreshCw aria-hidden size={20} />
          {t('account.switchRole')}
        </Link>
      )}

      <section aria-labelledby="display" className="flex flex-col gap-3">
        <SectionTitle id="display">{t('account.display')}</SectionTitle>
        <Card className="flex flex-col gap-5 p-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="inline-flex items-center gap-2 pb-2 text-label font-semibold">
              <Languages aria-hidden size={20} className="text-text-secondary" />
              {t('common.language')}
            </legend>
            <div className="flex flex-wrap gap-2">
              {LOCALES.map((l) => (
                <button
                  key={l}
                  type="button"
                  lang={l}
                  aria-pressed={l === locale}
                  onClick={() => {
                    if (session)
                      void supabaseBrowser()
                        .from('profiles')
                        .update({ locale: l })
                        .eq('id', session.profile.id)
                        .then(() => undefined);
                    router.replace(pathname, { locale: l });
                  }}
                  className={cn(
                    'min-h-touch-console rounded-full border px-4 text-label font-semibold',
                    l === locale
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border bg-surface',
                  )}
                >
                  {LOCALE_META[l].nativeName}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="inline-flex items-center gap-2 pb-2 text-label font-semibold">
              <Type aria-hidden size={20} className="text-text-secondary" />
              {t('account.fontSize')}
            </legend>
            <ChipGroup
              label={t('account.fontSize')}
              value={[String(prefs.fontScale)]}
              onChange={(v) => savePrefs({ fontScale: Number(v[0]) as FontScale })}
              options={[1, 1.25, 1.5, 2].map((s) => ({
                value: String(s),
                label: `${Math.round(s * 100)}%`,
              }))}
            />
            <p className="rounded-lg bg-bg p-3 text-body">{t('account.fontPreview')}</p>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="inline-flex items-center gap-2 pb-2 text-label font-semibold">
              <SunMoon aria-hidden size={20} className="text-text-secondary" />
              {t('account.theme')}
            </legend>
            <ChipGroup
              label={t('account.theme')}
              value={[prefs.theme]}
              onChange={(v) => savePrefs({ theme: v[0] as ThemePref })}
              options={[
                { value: 'system', label: t('account.themeSystem'), icon: SunMoon },
                { value: 'light', label: t('account.themeLight'), icon: Sun },
                { value: 'dark', label: t('account.themeDark'), icon: Moon },
              ]}
            />
          </fieldset>

          <Switch
            icon={Contrast}
            checked={prefs.highContrast}
            onChange={(v) => savePrefs({ highContrast: v })}
            label={t('account.contrast')}
            description={t('account.contrastHint')}
          />
          <Switch
            icon={BellRing}
            checked={prefs.urgentSound}
            onChange={(v) => savePrefs({ urgentSound: v })}
            label={t('account.urgentSound')}
            description={t('account.urgentSoundHint')}
          />
        </Card>
      </section>

      {session && <NotificationSettings />}

      <section aria-labelledby="consents" className="flex flex-col gap-3">
        <SectionTitle id="consents">{t('account.consents')}</SectionTitle>
        <Card className="divide-y divide-border px-4">
          {CONSENTS.map(([kind, Icon]) => {
            const c = latest(kind);
            const state = !c
              ? 'notAsked'
              : c.withdrawn_at
                ? 'withdrawn'
                : c.granted
                  ? 'granted'
                  : 'denied';
            return (
              <div key={kind} className="flex min-h-touch-primary items-center gap-3">
                <Icon aria-hidden size={22} className="text-text-secondary" />
                <span className="flex flex-1 flex-col">
                  <span className="text-body font-semibold">{t(`permissions.${kind}.name`)}</span>
                  <span
                    className={cn(
                      'text-caption',
                      state === 'granted' ? 'text-status-ready' : 'text-text-secondary',
                    )}
                  >
                    {t(`account.${state}`)}
                    {c && ` · ${fmt.date(c.withdrawn_at ?? c.recorded_at)}`}
                  </span>
                </span>
                {state === 'granted' && c && (
                  <Button
                    size="compact"
                    variant="ghost"
                    loading={busy === c.id}
                    onClick={async () => {
                      setBusy(c.id);
                      await supabaseBrowser()
                        .from('consents')
                        .update({ withdrawn_at: new Date().toISOString() })
                        .eq('id', c.id);
                      setBusy(null);
                      void load();
                    }}
                  >
                    {t('account.withdraw')}
                  </Button>
                )}
              </div>
            );
          })}
        </Card>
      </section>

      {documents && documents.length > 0 && (
        <section aria-labelledby="docs" className="flex flex-col gap-3">
          <SectionTitle id="docs">{t('account.documents')}</SectionTitle>
          <Card className="divide-y divide-border px-4">
            {documents.map((d) => {
              const days = d.expires_at
                ? Math.round((new Date(d.expires_at).getTime() - now.getTime()) / 86_400_000)
                : null;
              const tone =
                days === null || days < 0
                  ? 'text-status-blocked'
                  : days <= 30
                    ? 'text-status-checking'
                    : 'text-status-ready';
              return (
                <div key={d.id} className="flex min-h-touch-primary items-center gap-3">
                  <FileBadge aria-hidden size={22} className="text-text-secondary" />
                  <span className="flex flex-1 flex-col">
                    <span className="text-body font-semibold">
                      {lt(d.type as LocalizedText, locale)}
                    </span>
                    <span className={cn('text-caption font-semibold', tone)}>
                      {days === null
                        ? t('account.missingDoc')
                        : days < 0
                          ? t('account.expired')
                          : t('account.expiresOn', { date: fmt.date(d.expires_at!) })}
                      {days !== null && days >= 0 && days <= 30 && ` · ${t('account.renewSoon')}`}
                    </span>
                  </span>
                </div>
              );
            })}
          </Card>
        </section>
      )}

      <PasswordSettings />

      <section aria-labelledby="devices" className="flex flex-col gap-3">
        <SectionTitle id="devices">{t('account.devices')}</SectionTitle>
        <Card className="divide-y divide-border px-4">
          {devices === null && <Skeleton className="my-4 h-10" />}
          {devices?.map((d) => {
            const current = d.session_id === session?.claims.session_id;
            return (
              <div key={d.id} className="flex min-h-touch-primary items-center gap-3">
                <Smartphone aria-hidden size={22} className="text-text-secondary" />
                <span className="flex flex-1 flex-col">
                  <span className="text-body font-semibold">
                    {d.label}
                    {current && (
                      <span className="ms-2 rounded-full bg-primary-subtle px-2 py-0.5 text-caption font-bold text-primary">
                        {t('account.thisDevice')}
                      </span>
                    )}
                  </span>
                  <span className="text-caption text-text-secondary">
                    {t('account.lastSeen', { time: fmt.ago(d.last_seen_at, now) })}
                  </span>
                </span>
                {!current && (
                  <Button
                    size="compact"
                    variant="ghost"
                    loading={busy === d.id}
                    onClick={async () => {
                      setBusy(d.id);
                      await supabaseBrowser().rpc('revoke_device', { p_device: d.id });
                      setBusy(null);
                      void load();
                    }}
                  >
                    {t('account.revoke')}
                  </Button>
                )}
              </div>
            );
          })}
        </Card>
      </section>

      <MyData />

      <Button
        variant="ghost"
        size="field"
        icon={LogOut}
        loading={busy === 'signout'}
        onClick={async () => {
          setBusy('signout');
          await signOut();
          router.replace('/login');
        }}
        className="text-status-blocked"
      >
        {t('account.signOut')}
      </Button>
    </FieldShell>
  );
}
