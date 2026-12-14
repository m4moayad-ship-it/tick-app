'use client';

import { CheckCircle2, KeyRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Field, PasswordInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { changePassword } from '@/lib/auth/browser';
import type { AuthErrorCode } from '@/lib/auth/errors';
import { AUTH_RULES, passwordProblem } from '@/lib/auth/rules';
import { supabaseBrowser } from '@/lib/supabase/client';

/**
 * كلمة السر في "حسابي": من دخل برمز أو Google يضع كلمة سر ليدخل بها بلا انتظار إيميل،
 * ومن عنده كلمة سر يغيّرها بعد كتابة الحالية. حسابات العرض لا تُعرض لها (الدخول بضغطة).
 */
export function PasswordSettings() {
  const t = useTranslations('account.password');
  const tl = useTranslations('login');
  const { session } = useSession();
  const ids = { current: useId(), next: useId() };
  const [state, setState] = useState<{ email: string; has: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const [saved, setSaved] = useState(false);
  const isDemo = session?.isDemo ?? true;

  useEffect(() => {
    if (isDemo) return;
    const db = supabaseBrowser();
    void Promise.all([db.auth.getUser(), db.rpc('i_have_password')]).then(([u, has]) => {
      if (u.data.user?.email) setState({ email: u.data.user.email, has: Boolean(has.data) });
    });
  }, [isDemo]);

  if (isDemo) return null;

  async function save() {
    if (!state) return;
    if (passwordProblem(next)) {
      setError('weak_password');
      return;
    }
    setBusy(true);
    const res = await changePassword(state.email, state.has ? current : null, next);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setState({ ...state, has: true });
    setOpen(false);
    setCurrent('');
    setNext('');
    setError(null);
    setSaved(true);
  }

  const message = (code: AuthErrorCode) =>
    code === 'wrong_password'
      ? t('wrongCurrent')
      : tl.has(`errors.${code}`)
        ? tl(`errors.${code}`)
        : tl('errors.unavailable');

  return (
    <section aria-labelledby="password" className="flex flex-col gap-3">
      <SectionTitle id="password">{t('title')}</SectionTitle>
      <Card className="flex flex-col gap-4 p-4">
        {state === null ? (
          <Skeleton className="h-10" />
        ) : (
          <>
            <p className="flex items-start gap-3 text-body">
              <KeyRound aria-hidden size={22} className="mt-0.5 shrink-0 text-text-secondary" />
              <span>
                {state.has ? t('has', { email: state.email }) : t('none', { email: state.email })}
              </span>
            </p>
            {saved && <InlineAlert tone="success" icon={CheckCircle2} title={t('saved')} />}
            {open ? (
              <form
                className="flex flex-col gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                {/* اسم المستخدم المخفي يساعد مدير كلمات السر على ربطها بالإيميل الصحيح */}
                <input type="email" autoComplete="username" value={state.email} readOnly hidden />
                {state.has && (
                  <Field htmlFor={ids.current} label={t('current')}>
                    <PasswordInput
                      id={ids.current}
                      autoComplete="current-password"
                      value={current}
                      onChange={(e) => setCurrent(e.target.value)}
                      showLabel={tl('showPassword')}
                      hideLabel={tl('hidePassword')}
                      aria-invalid={error === 'wrong_password' || undefined}
                      required
                    />
                  </Field>
                )}
                <Field htmlFor={ids.next} label={tl('newPassword')} hint={tl('passwordHint')}>
                  <PasswordInput
                    id={ids.next}
                    autoComplete="new-password"
                    minLength={AUTH_RULES.passwordMin}
                    value={next}
                    onChange={(e) => {
                      setNext(e.target.value);
                      if (error === 'weak_password') setError(null);
                    }}
                    showLabel={tl('showPassword')}
                    hideLabel={tl('hidePassword')}
                    aria-invalid={error === 'weak_password' || undefined}
                    aria-describedby={`${ids.next}-hint`}
                    required
                  />
                </Field>
                {error && (
                  <p role="alert" className="text-label font-semibold text-status-blocked">
                    {message(error)}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="field" icon={KeyRound} loading={busy}>
                    {tl('savePassword')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="field"
                    onClick={() => {
                      setOpen(false);
                      setError(null);
                    }}
                  >
                    {t('cancel')}
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                variant="secondary"
                size="field"
                icon={KeyRound}
                className="self-start"
                onClick={() => {
                  setOpen(true);
                  setSaved(false);
                }}
              >
                {state.has ? t('change') : t('set')}
              </Button>
            )}
          </>
        )}
      </Card>
    </section>
  );
}
