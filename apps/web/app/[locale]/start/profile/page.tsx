'use client';

import { normalizePhone, profileProblem, type Gender, type ProfileProblem } from '@tick/domain';
import { LOCALE_META, LOCALES, type Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Camera, Check, ShieldCheck } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, TextInput } from '@/components/ui/forms';
import { Avatar, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useRouter } from '@/i18n/navigation';
import { homeFor, safeNext } from '@/lib/auth/rules';
import { uploadAvatar, useAvatarUrl } from '@/lib/onboarding';
import { decodeClaims } from '@/lib/supabase/claims';
import { supabaseBrowser } from '@/lib/supabase/client';

const noSubscribe = () => () => {};
const readSearch = () => window.location.search;

export default function ProfileSetupPage() {
  const search = useSyncExternalStore(noSubscribe, readSearch, () => '');
  return <ProfileSetup params={new URLSearchParams(search)} />;
}

interface Loaded {
  userId: string;
  companyRole: string | null;
  profile: Tables<'profiles'>;
  gender: Gender | null;
  hasConsent: boolean;
}

/**
 * أسئلة الملف: الاسم الكامل، اللغة، الجنس (اختياري، يراه المدير فقط)، الصورة، الجوال، المسمى،
 * وموافقة الخصوصية. أول مرة بعد التسجيل، ومن "حسابي" لاحقاً لتعديلها (?edit=1).
 */
function ProfileSetup({ params }: { params: URLSearchParams }) {
  const t = useTranslations('profileSetup');
  const tp = useTranslations('permissions');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const ids = { name: useId(), phone: useId(), title: useId(), lang: useId(), photo: useId() };
  const fileRef = useRef<HTMLInputElement>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [name, setName] = useState('');
  const [lang, setLang] = useState<Locale>(locale);
  const [gender, setGender] = useState<Gender | 'none'>('none');
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<ProfileProblem | 'photo' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const avatarUrl = useAvatarUrl(avatar);
  const next = safeNext(params.get('next'));

  useEffect(() => {
    void (async () => {
      const db = supabaseBrowser();
      const { data } = await db.auth.getSession();
      const claims = data.session ? decodeClaims(data.session.access_token) : null;
      if (!claims) return router.replace('/login');
      const [{ data: profile }, { data: priv }, { count }] = await Promise.all([
        db.from('profiles').select('*').eq('id', claims.sub).single(),
        db.from('profile_private').select('gender').eq('user_id', claims.sub).maybeSingle(),
        db
          .from('consents')
          .select('id', { count: 'exact', head: true })
          .eq('kind', 'data_processing')
          .eq('granted', true)
          .is('withdrawn_at', null),
      ]);
      if (!profile) return router.replace('/login');
      setLoaded({
        userId: claims.sub,
        companyRole: claims.company_id ? (claims.app_role ?? null) : null,
        profile,
        gender: (priv?.gender as Gender | null) ?? null,
        hasConsent: (count ?? 0) > 0,
      });
      setName(lt(profile.full_name as LocalizedText, locale));
      setPhone(profile.phone ?? '');
      setTitle(profile.job_title ?? '');
      setAvatar(profile.avatar_path);
      setGender((priv?.gender as Gender | null) ?? 'none');
    })();
  }, [locale, router]);

  const first = Boolean(loaded && !loaded.profile.onboarded_at);
  const needsPrivacy = Boolean(loaded && !loaded.hasConsent);

  const pickPhoto = async (file: File | undefined) => {
    if (!file || !loaded) return;
    setUploading(true);
    setProblem(null);
    try {
      setAvatar(await uploadAvatar(loaded.userId, file, avatar));
    } catch {
      setProblem('photo');
    }
    setUploading(false);
  };

  const save = async () => {
    if (!loaded) return;
    const p = profileProblem({ name, phone, jobTitle: title, privacy, first: needsPrivacy });
    if (p) return setProblem(p);
    setBusy(true);
    const { error } = await supabaseBrowser().rpc('save_my_profile', {
      p_full_name: name,
      p_locale: lang,
      p_phone: normalizePhone(phone) ?? '',
      p_job_title: title,
      p_gender: gender === 'none' ? undefined : gender,
      p_avatar_path: avatar ?? '',
      p_privacy: privacy,
    });
    setBusy(false);
    if (error) return setProblem('failed');
    if (params.get('edit')) return router.replace('/m/account', { locale: lang });
    const target = next ?? (loaded.companyRole ? homeFor(loaded.companyRole) : '/start');
    // الخصوصية تمت هنا؛ تمهيد الأذونات يكمل بالإشعارات والكاميرا والموقع
    router.replace(first ? `/welcome?skip=data&next=${encodeURIComponent(target)}` : target, {
      locale: lang,
    });
  };

  const err = (k: ProfileProblem) => (problem === k ? t(`errors.${k}`) : undefined);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-6">
      <div className="flex flex-col items-center gap-3 pt-4 text-center">
        <LogoMark size={56} />
        <h1 className="text-h1 font-bold">{params.get('edit') ? t('editTitle') : t('title')}</h1>
        <p className="text-body-lg text-text-secondary">{t('subtitle')}</p>
      </div>

      {!loaded ? (
        <div className="flex flex-col gap-4">
          <Skeleton className="mx-auto size-24 rounded-full" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="flex flex-col items-center gap-2">
            <Avatar name={name || '؟'} size={96} src={avatarUrl} />
            <input
              ref={fileRef}
              id={ids.photo}
              type="file"
              accept="image/*"
              capture="user"
              className="sr-only"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
            <Button
              variant="tertiary"
              size="console"
              icon={Camera}
              loading={uploading}
              onClick={() => fileRef.current?.click()}
            >
              {avatar ? t('changePhoto') : t('addPhoto')}
            </Button>
            {problem === 'photo' && (
              <p role="alert" className="text-caption font-semibold text-status-blocked">
                {t('errors.photo')}
              </p>
            )}
          </div>

          <Field htmlFor={ids.name} label={t('name')} error={err('name')}>
            <TextInput
              id={ids.name}
              value={name}
              autoComplete="name"
              maxLength={80}
              aria-invalid={problem === 'name' || undefined}
              aria-describedby={problem === 'name' ? `${ids.name}-error` : undefined}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </Field>

          <Field htmlFor={ids.lang} label={t('language')} hint={t('languageHint')}>
            <select
              id={ids.lang}
              value={lang}
              onChange={(e) => setLang(e.target.value as Locale)}
              aria-describedby={`${ids.lang}-hint`}
              className="min-h-touch-min rounded-lg border border-border-input bg-surface px-4 text-body"
            >
              {LOCALES.map((l) => (
                <option key={l} value={l} lang={l}>
                  {LOCALE_META[l].nativeName}
                </option>
              ))}
            </select>
          </Field>

          <div className="flex flex-col gap-1.5">
            <span className="text-label font-semibold">{t('gender')}</span>
            <ChipGroup<Gender | 'none'>
              label={t('gender')}
              value={[gender]}
              onChange={(v) => setGender(v[0] ?? 'none')}
              options={(['male', 'female', 'none'] as const).map((g) => ({
                value: g,
                label: t(`genders.${g}`),
              }))}
            />
            <p className="inline-flex items-center gap-1 text-caption text-text-secondary">
              <ShieldCheck aria-hidden size={16} className="shrink-0" />
              {t('genderHint')}
            </p>
          </div>

          <Field htmlFor={ids.phone} label={t('phone')} hint={t('phoneHint')} error={err('phone')}>
            <TextInput
              id={ids.phone}
              type="tel"
              dir="ltr"
              inputMode="tel"
              autoComplete="tel"
              placeholder="+966 5x xxx xxxx"
              value={phone}
              aria-invalid={problem === 'phone' || undefined}
              aria-describedby={problem === 'phone' ? `${ids.phone}-error` : `${ids.phone}-hint`}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>

          <Field
            htmlFor={ids.title}
            label={t('jobTitle')}
            hint={t('jobTitleHint')}
            error={err('title')}
          >
            <TextInput
              id={ids.title}
              value={title}
              maxLength={80}
              autoComplete="organization-title"
              aria-describedby={`${ids.title}-hint`}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>

          {needsPrivacy && (
            <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
              <p className="text-label font-semibold">{tp('data_processing.title')}</p>
              <p className="text-caption text-text-secondary">{tp('data_processing.body')}</p>
              <label className="flex min-h-touch-min cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={privacy}
                  onChange={(e) => {
                    setPrivacy(e.target.checked);
                    if (problem === 'privacy') setProblem(null);
                  }}
                  aria-invalid={problem === 'privacy' || undefined}
                  className="size-6 shrink-0 accent-primary"
                />
                <span className="text-label font-semibold">{t('privacy')}</span>
              </label>
              {problem === 'privacy' && (
                <p role="alert" className="text-caption font-semibold text-status-blocked">
                  {t('errors.privacy')}
                </p>
              )}
            </div>
          )}

          {problem === 'failed' && (
            <p role="alert" className="text-center text-label font-semibold text-status-blocked">
              {t('errors.failed')}
            </p>
          )}
          <Button type="submit" size="primary" fullWidth icon={Check} loading={busy}>
            {first ? t('continue') : t('save')}
          </Button>
        </form>
      )}
    </main>
  );
}
