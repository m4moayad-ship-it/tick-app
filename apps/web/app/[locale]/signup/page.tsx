'use client';

import { ArrowLeft, KeyRound, LogIn, Mail, UserPlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, useSyncExternalStore, useTransition } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Field, OtpInput, PasswordInput, TextInput } from '@/components/ui/forms';
import { GoogleMark } from '@/components/google-mark';
import { LegalLinks } from '@/components/legal-links';
import { Link, useRouter } from '@/i18n/navigation';
import {
  resendSignUpCode,
  sendSignUpCode,
  signInWithGoogle,
  signUpWithPassword,
  verifySignInCode,
} from '@/lib/auth/browser';
import type { AuthErrorCode } from '@/lib/auth/errors';
import {
  AUTH_RULES,
  LOGIN_EMAIL_KEY,
  normalizeEmail,
  passwordProblem,
  routeAfterSignIn,
  safeNext,
} from '@/lib/auth/rules';

const GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === 'on';

const noSubscribe = () => () => {};
const readSearch = () => window.location.search;

export default function SignUpPage() {
  const search = useSyncExternalStore(noSubscribe, readSearch, () => '');
  return <SignUpScreen key={search} params={search ? new URLSearchParams(search) : null} />;
}

type Method = 'password' | 'code';

/**
 * إنشاء حساب: إيميل + كلمة سر، أو رمز على الإيميل، أو Google. التأكيد برمز من 6 أرقام.
 * بعدها أسئلة الملف، ثم "أنشئ شركتك" أو "انضم برمز" — الحساب لا يرى أي شركة قبل ذلك.
 */
function SignUpScreen({ params }: { params: URLSearchParams | null }) {
  const t = useTranslations('signup');
  const tl = useTranslations('login');
  const locale = useLocale();
  const router = useRouter();
  const ids = { email: useId(), password: useId() };
  const next = safeNext(params?.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [method, setMethod] = useState<Method>('password');
  const [stage, setStage] = useState<'start' | 'code'>('start');
  const [code, setCode] = useState('');
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const [seconds, setSeconds] = useState<number>(AUTH_RULES.resendSeconds);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (stage === 'start' || seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [stage, seconds]);

  const message = (c: AuthErrorCode) =>
    tl.has(`errors.${c}`) ? tl(`errors.${c}`) : tl('errors.unavailable');

  const send = (again = false) =>
    start(async () => {
      if (!normalizeEmail(email)) return setError('invalid_email');
      if (method === 'password' && passwordProblem(password)) return setError('weak_password');
      const res =
        method === 'code'
          ? await sendSignUpCode(email)
          : again
            ? await resendSignUpCode(email)
            : await signUpWithPassword(email, password);
      if (!res.ok) return setError(res.error);
      setError(null);
      setCode('');
      setStage('code');
      setSeconds(AUTH_RULES.resendSeconds);
    });

  const verify = (value: string) =>
    start(async () => {
      const res = await verifySignInCode(email, value);
      if (!res.ok) {
        setError(res.error);
        setCode('');
        return;
      }
      router.replace(routeAfterSignIn(res.session, next));
    });

  const formError = error && error !== 'invalid_email' && error !== 'weak_password' && (
    <div role="alert" className="flex flex-col items-center gap-2 text-center">
      <p className="text-label font-semibold text-status-blocked">{message(error)}</p>
      {error === 'already_registered' && (
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}
          onClick={() => {
            try {
              sessionStorage.setItem(LOGIN_EMAIL_KEY, normalizeEmail(email) ?? email);
            } catch {
              // يكتب الإيميل مرة أخرى في شاشة الدخول
            }
          }}
          className="inline-flex min-h-touch-min items-center gap-2 rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          <LogIn aria-hidden size={20} />
          {t('haveAccount')}
        </Link>
      )}
    </div>
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-4 py-6">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>
      <div className="flex flex-col items-center gap-3 pt-6 text-center">
        <LogoMark size={72} />
        <h1 className="text-display font-bold">
          {stage === 'start' ? t('title') : t('codeTitle')}
        </h1>
        <p className="text-body-lg text-text-secondary">
          {stage === 'start'
            ? t('subtitle')
            : tl('codeSent', {
                email: normalizeEmail(email) ?? email,
                minutes: AUTH_RULES.codeMinutes,
              })}
        </p>
      </div>

      {stage === 'start' ? (
        <div className="flex flex-col gap-6">
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <Field
              htmlFor={ids.email}
              label={tl('emailLabel')}
              error={error === 'invalid_email' ? message(error) : undefined}
            >
              <TextInput
                id={ids.email}
                type="email"
                dir="ltr"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={email}
                aria-invalid={error === 'invalid_email' || undefined}
                aria-describedby={error === 'invalid_email' ? `${ids.email}-error` : undefined}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error === 'invalid_email') setError(null);
                }}
                required
              />
            </Field>
            {method === 'password' && (
              <Field
                htmlFor={ids.password}
                label={tl('passwordLabel')}
                hint={tl('passwordHint')}
                error={error === 'weak_password' ? message(error) : undefined}
              >
                <PasswordInput
                  id={ids.password}
                  autoComplete="new-password"
                  minLength={AUTH_RULES.passwordMin}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error === 'weak_password') setError(null);
                  }}
                  showLabel={tl('showPassword')}
                  hideLabel={tl('hidePassword')}
                  aria-invalid={error === 'weak_password' || undefined}
                  aria-describedby={
                    error === 'weak_password' ? `${ids.password}-error` : `${ids.password}-hint`
                  }
                  required
                />
              </Field>
            )}
            {formError}
            <Button
              type="submit"
              size="primary"
              fullWidth
              icon={method === 'password' ? UserPlus : undefined}
              iconEnd={method === 'code' ? ArrowLeft : undefined}
              flipIconEnd
              loading={pending}
            >
              {method === 'password' ? t('create') : tl('sendCode')}
            </Button>
          </form>

          <Button
            variant="tertiary"
            size="field"
            fullWidth
            icon={method === 'password' ? Mail : KeyRound}
            onClick={() => {
              setMethod(method === 'password' ? 'code' : 'password');
              setError(null);
            }}
          >
            {method === 'password' ? t('useCode') : t('usePassword')}
          </Button>

          {GOOGLE && (
            <>
              <div className="flex items-center gap-3 text-label text-text-tertiary">
                <span aria-hidden className="h-px flex-1 bg-border" />
                {tl('or')}
                <span aria-hidden className="h-px flex-1 bg-border" />
              </div>
              <Button
                variant="secondary"
                size="field"
                fullWidth
                icon={GoogleMark}
                loading={pending}
                onClick={() =>
                  start(async () => {
                    const res = await signInWithGoogle(locale, next);
                    if (!res.ok) setError(res.error);
                  })
                }
              >
                {t('google')}
              </Button>
            </>
          )}
          <p className="text-center text-caption text-text-tertiary">{t('terms')}</p>
          <LegalLinks />
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <OtpInput
            value={code}
            label={tl('codeLabel')}
            invalid={Boolean(error)}
            onChange={(v) => {
              setCode(v);
              setError(null);
              if (v.length === AUTH_RULES.codeLength && !pending) verify(v);
            }}
          />
          {formError}
          <p className="inline-flex items-center justify-center gap-2 text-center text-label text-text-secondary">
            <Mail aria-hidden size={18} className="shrink-0" />
            {t('codeNote')}
          </p>
          <div className="flex flex-col items-center gap-2">
            {seconds > 0 ? (
              <p className="text-label tabular-nums text-text-secondary">
                {tl('resendIn', { seconds })}
              </p>
            ) : (
              <Button
                variant="tertiary"
                size="console"
                onClick={() => send(true)}
                loading={pending}
              >
                {tl('resend')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="console"
              onClick={() => {
                setStage('start');
                setError(null);
              }}
            >
              {tl('changeEmail')}
            </Button>
          </div>
        </div>
      )}

      <div className="mt-auto flex justify-center border-t border-border pt-6">
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'}
          className="inline-flex min-h-touch-min items-center gap-2 rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          <LogIn aria-hidden size={20} />
          {t('haveAccount')}
        </Link>
      </div>
    </main>
  );
}
