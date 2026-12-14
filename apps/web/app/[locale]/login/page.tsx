'use client';

import { ArrowLeft, KeyRound, LogIn, Mail, Sparkles, UserPlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useState, useSyncExternalStore, useTransition } from 'react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { GoogleMark } from '@/components/google-mark';
import { LegalLinks } from '@/components/legal-links';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Field, OtpInput, PasswordInput, TextInput } from '@/components/ui/forms';
import { Link, useRouter } from '@/i18n/navigation';
import {
  resetPassword,
  sendResetCode,
  sendSignInCode,
  signInWithGoogle,
  signInWithPassword,
  verifySignInCode,
  type SignInResult,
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

/** زر Google يظهر بعد تفعيله في Supabase ووضع متغير البناء (docs/DEPLOY.md). */
const GOOGLE = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN === 'on';

const noSubscribe = () => () => {};
const readStart = () => {
  let email = '';
  try {
    email = sessionStorage.getItem(LOGIN_EMAIL_KEY) ?? '';
  } catch {
    // تخزين المتصفح مقفل: يكتب الشخص إيميله بنفسه
  }
  return `${window.location.search}|${email}`;
};

// بلا Suspense: الخادم يرسل الشاشة كاملة فوراً، ونفس الشكل في أول رسم بالمتصفح (لا استبدال يؤخر LCP).
// معاملات الرابط (?next و ?method و ?error) والإيميل المحفوظ تُقرأ بعد التحميل، ونعيد البناء فقط إن وُجدت.
export default function LoginPage() {
  const start = useSyncExternalStore(noSubscribe, readStart, () => '|');
  const [search, email] = [
    start.slice(0, start.lastIndexOf('|')),
    start.slice(start.lastIndexOf('|') + 1),
  ];
  return (
    <LoginScreen
      key={start}
      params={search ? new URLSearchParams(search) : null}
      initialEmail={email}
    />
  );
}

type Stage = 'start' | 'code' | 'reset';
type Method = 'password' | 'code';

/**
 * الدخول: إيميل + كلمة سر، أو رمز من 6 أرقام على الإيميل، أو حساب Google.
 * "نسيت كلمة السر" برمز على الإيميل أيضاً. محلياً تصل الرسائل إلى Mailpit: http://127.0.0.1:54324
 */
function LoginScreen({
  params,
  initialEmail,
}: {
  params: URLSearchParams | null;
  initialEmail: string;
}) {
  const t = useTranslations('login');
  const tc = useTranslations('common');
  const locale = useLocale();
  const router = useRouter();
  const ids = { email: useId(), password: useId(), newPassword: useId() };
  const next = safeNext(params?.get('next'));
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [method, setMethod] = useState<Method>(
    params?.get('method') === 'code' || initialEmail ? 'code' : 'password',
  );
  const [stage, setStage] = useState<Stage>('start');
  const [code, setCode] = useState('');
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<AuthErrorCode | null>(
    (params?.get('error') as AuthErrorCode | null) ?? null,
  );
  const [seconds, setSeconds] = useState<number>(AUTH_RULES.resendSeconds);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (stage === 'start' || seconds <= 0) return;
    const id = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [stage, seconds]);

  const message = (code: AuthErrorCode) =>
    t.has(`errors.${code}`) ? t(`errors.${code}`) : t('errors.unavailable');

  const done = (res: SignInResult) => {
    if (!res.ok) return false;
    try {
      sessionStorage.removeItem(LOGIN_EMAIL_KEY);
    } catch {
      // لا شيء محفوظ
    }
    router.replace(routeAfterSignIn(res.session, next));
    return true;
  };

  const sendCode = (kind: 'code' | 'reset') =>
    start(async () => {
      if (!normalizeEmail(email)) {
        setError('invalid_email');
        return;
      }
      const res = kind === 'code' ? await sendSignInCode(email) : await sendResetCode(email);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setError(null);
      setCode('');
      setVerified(false);
      setStage(kind);
      setSeconds(AUTH_RULES.resendSeconds);
    });

  const signIn = () =>
    start(async () => {
      const res = await signInWithPassword(email, password);
      if (!done(res) && !res.ok) setError(res.error);
    });

  const verify = (value: string) =>
    start(async () => {
      const res = await verifySignInCode(email, value);
      if (!done(res) && !res.ok) {
        setError(res.error);
        setCode('');
      }
    });

  const saveNewPassword = () =>
    start(async () => {
      if (passwordProblem(newPassword)) {
        setError('weak_password');
        return;
      }
      const res = await resetPassword(email, code, newPassword, verified);
      if (done(res) || res.ok) return;
      if (res.verified) setVerified(true);
      else setCode('');
      setError(res.error);
    });

  const back = () => {
    setStage('start');
    setError(null);
    setCode('');
  };

  const emailField = (
    <Field
      htmlFor={ids.email}
      label={t('emailLabel')}
      error={error === 'invalid_email' ? message(error) : undefined}
    >
      <TextInput
        id={ids.email}
        type="email"
        dir="ltr"
        inputMode="email"
        autoComplete="username"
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
  );

  const resend = (kind: 'code' | 'reset') =>
    seconds > 0 ? (
      <p className="text-label tabular-nums text-text-secondary">{t('resendIn', { seconds })}</p>
    ) : (
      <Button variant="tertiary" size="console" onClick={() => sendCode(kind)} loading={pending}>
        {t('resend')}
      </Button>
    );

  const formError = error && error !== 'invalid_email' && (
    <p role="alert" className="text-center text-label font-semibold text-status-blocked">
      {message(error)}
    </p>
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-8 px-4 py-6">
      <div className="flex justify-end">
        <LanguageSwitcher />
      </div>
      <div className="flex flex-col items-center gap-3 pt-6 text-center">
        <LogoMark size={72} />
        <h1 className="text-display font-bold">
          {stage === 'start' ? t('title') : stage === 'code' ? t('codeTitle') : t('resetTitle')}
        </h1>
        <p className="text-body-lg text-text-secondary">
          {stage === 'start'
            ? t('subtitle')
            : t('codeSent', {
                email: normalizeEmail(email) ?? email,
                minutes: AUTH_RULES.codeMinutes,
              })}
        </p>
      </div>

      {stage === 'start' && (
        <div className="flex flex-col gap-6">
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (method === 'password') signIn();
              else sendCode('code');
            }}
          >
            {emailField}
            {method === 'password' && (
              <div className="flex flex-col gap-1">
                <Field htmlFor={ids.password} label={t('passwordLabel')}>
                  <PasswordInput
                    id={ids.password}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    showLabel={t('showPassword')}
                    hideLabel={t('hidePassword')}
                    aria-invalid={error === 'wrong_password' || undefined}
                    required
                  />
                </Field>
                <Button
                  variant="ghost"
                  size="compact"
                  className="self-end"
                  onClick={() => sendCode('reset')}
                >
                  {t('forgot')}
                </Button>
              </div>
            )}
            {formError}
            <Button
              type="submit"
              size="primary"
              fullWidth
              icon={method === 'password' ? LogIn : undefined}
              iconEnd={method === 'code' ? ArrowLeft : undefined}
              flipIconEnd
              loading={pending}
            >
              {method === 'password' ? t('signIn') : t('sendCode')}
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
                {t('or')}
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
        </div>
      )}

      {stage === 'code' && (
        <div className="flex flex-col gap-6">
          <OtpInput
            value={code}
            label={t('codeLabel')}
            invalid={Boolean(error)}
            onChange={(v) => {
              setCode(v);
              setError(null);
              if (v.length === AUTH_RULES.codeLength && !pending) verify(v);
            }}
          />
          {formError}
          <p className="inline-flex items-center justify-center gap-2 text-label text-text-secondary">
            <Mail aria-hidden size={18} />
            {t('emailNote')}
          </p>
          <div className="flex flex-col items-center gap-2">
            {resend('code')}
            <Button variant="ghost" size="console" onClick={back}>
              {t('changeEmail')}
            </Button>
          </div>
        </div>
      )}

      {stage === 'reset' && (
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            saveNewPassword();
          }}
        >
          {!verified && (
            <OtpInput
              value={code}
              label={t('codeLabel')}
              invalid={error === 'wrong_code'}
              onChange={(v) => {
                setCode(v);
                if (error === 'wrong_code') setError(null);
              }}
            />
          )}
          <Field htmlFor={ids.newPassword} label={t('newPassword')} hint={t('passwordHint')}>
            <PasswordInput
              id={ids.newPassword}
              autoComplete="new-password"
              minLength={AUTH_RULES.passwordMin}
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (error === 'weak_password') setError(null);
              }}
              showLabel={t('showPassword')}
              hideLabel={t('hidePassword')}
              aria-invalid={error === 'weak_password' || undefined}
              aria-describedby={`${ids.newPassword}-hint`}
              required
            />
          </Field>
          {formError}
          <Button type="submit" size="primary" fullWidth icon={KeyRound} loading={pending}>
            {t('savePassword')}
          </Button>
          <div className="flex flex-col items-center gap-2">
            {!verified && resend('reset')}
            <Button variant="ghost" size="console" onClick={back}>
              {t('backToSignIn')}
            </Button>
          </div>
        </form>
      )}

      {stage === 'start' && (
        <Link
          href={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'}
          className="inline-flex min-h-touch-min items-center justify-center gap-2 rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          <UserPlus aria-hidden size={20} />
          {t('noAccount')}
        </Link>
      )}

      <div className="mt-auto flex flex-col items-center gap-2 border-t border-border pt-6">
        <Link
          href="/demo"
          className="inline-flex min-h-touch-min items-center gap-2 rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          <Sparkles aria-hidden size={20} />
          {t('tryDemo')}
        </Link>
        <p className="text-caption text-text-tertiary">{tc('demoNote')}</p>
        <LegalLinks />
      </div>
    </main>
  );
}
