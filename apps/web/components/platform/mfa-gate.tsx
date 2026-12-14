'use client';

import { KeyRound, ShieldCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { Card, Skeleton } from '@/components/ui/primitives';
import { supabaseBrowser } from '@/lib/supabase/client';

type Enrolling = { id: string; qr: string; secret: string };

/** رمز TOTP المكتوب بلا مسافات */
export const cleanCode = (s: string) => s.replace(/\s/g, '');

/** QR ومفتاح ربط جهاز مصادقة جديد (أول مرة، أو جهاز إضافي من صفحة الأمان) */
export function EnrollPanel({ factor }: { factor: Enrolling }) {
  const t = useTranslations('platform.mfa');
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- QR من Supabase كـ data URI */}
      <img src={factor.qr} alt={t('qrA11y')} className="mx-auto size-48 rounded-lg bg-surface" />
      <div className="flex flex-col gap-1">
        <span className="text-caption text-text-secondary">{t('secret')}</span>
        <code
          dir="ltr"
          data-testid="totp-secret"
          className="break-all rounded-lg bg-bg p-3 text-center font-mono text-label"
        >
          {factor.secret}
        </code>
      </div>
    </>
  );
}

export function CodeInput({
  id,
  value,
  onChange,
  label,
  error,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  label: string;
  error?: string;
}) {
  return (
    <Field htmlFor={id} label={label} error={error}>
      <TextInput
        id={id}
        dir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={7}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="text-center font-mono tracking-widest"
        required
      />
    </Field>
  );
}

/**
 * التحقق بخطوتين: تفعيل أول مرة (QR + مفتاح)، ثم رمز التطبيق في كل جلسة جديدة.
 * يقبل الرمز من أي جهاز مربوط (يُجرّب على كل جهاز)، ومن ضاع جواله يدخل برمز احتياطي.
 */
export function MfaGate({ onDone }: { onDone: () => void }) {
  const t = useTranslations('platform.mfa');
  const id = useId();
  const [factors, setFactors] = useState<string[] | null>(null);
  const [enrolling, setEnrolling] = useState<Enrolling | null>(null);
  const [mode, setMode] = useState<'code' | 'recovery'>('code');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState('');
  const [error, setError] = useState<'code' | 'failed' | 'wrongCode' | 'tooMany' | null>(null);
  const [notice, setNotice] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (isCancelled: () => boolean = () => false) => {
    const db = supabaseBrowser();
    const { data, error: e } = await db.auth.mfa.listFactors();
    if (isCancelled()) return;
    if (e) return setError('failed');
    if (data.totp.length > 0) {
      setEnrolling(null);
      return setFactors(data.totp.map((f) => f.id));
    }
    // تفعيل لم يكتمل سابقاً: يُحذف ويبدأ من جديد
    for (const f of data.all.filter((x) => x.factor_type === 'totp' && x.status !== 'verified'))
      await db.auth.mfa.unenroll({ factorId: f.id });
    const { data: en, error: e2 } = await db.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'Tick',
    });
    if (isCancelled()) return;
    if (e2 || !en) return setError('failed');
    setFactors([]);
    setEnrolling({ id: en.id, qr: en.totp.qr_code, secret: en.totp.secret });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => void load(() => cancelled), 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load]);

  async function verify() {
    setBusy(true);
    setError(null);
    const db = supabaseBrowser();
    const ids = enrolling ? [enrolling.id] : (factors ?? []);
    for (const factorId of ids) {
      const { error: e } = await db.auth.mfa.challengeAndVerify({
        factorId,
        code: cleanCode(code),
      });
      if (!e) {
        setBusy(false);
        return onDone();
      }
    }
    setBusy(false);
    setError('code');
  }

  async function redeem() {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabaseBrowser().rpc('mfa_recovery_use', {
      p_code: recovery,
    });
    const r = data as { ok: boolean; error?: string } | null;
    if (e || !r) {
      setBusy(false);
      return setError('failed');
    }
    if (!r.ok) {
      setBusy(false);
      return setError(r.error === 'too_many' ? 'tooMany' : 'wrongCode');
    }
    // الأجهزة القديمة حُذفت في القاعدة: يبدأ ربط الجوال الجديد
    setRecovery('');
    setMode('code');
    setNotice(true);
    setFactors(null);
    await load();
    setBusy(false);
  }

  const ready = factors !== null;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <span className="inline-flex size-14 items-center justify-center rounded-full bg-primary-subtle text-primary">
          {mode === 'recovery' ? (
            <KeyRound aria-hidden size={30} />
          ) : (
            <ShieldCheck aria-hidden size={30} />
          )}
        </span>
        <h1 className="text-h1 font-bold">
          {mode === 'recovery'
            ? t('recoveryTitle')
            : enrolling
              ? t('enrollTitle')
              : t('challengeTitle')}
        </h1>
        <p className="text-body text-text-secondary">
          {mode === 'recovery' ? t('recoveryBody') : t('body')}
        </p>
      </div>
      <Card className="flex flex-col gap-4 p-5">
        {notice && (
          <p role="status" className="text-label font-semibold text-status-ready">
            {t('recoveryDone')}
          </p>
        )}
        {!ready && !error && <Skeleton className="h-48" />}
        {mode === 'code' && enrolling && (
          <>
            <p className="text-label">{t('enrollBody')}</p>
            <EnrollPanel factor={enrolling} />
          </>
        )}
        {mode === 'code' && ready && !enrolling && (
          <p className="text-label">
            {t('challengeBody')}
            {factors.length > 1 && (
              <span className="block text-caption text-text-secondary">{t('severalDevices')}</span>
            )}
          </p>
        )}
        {mode === 'code' && ready && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
          >
            <CodeInput
              id={id}
              value={code}
              onChange={setCode}
              label={t('code')}
              error={error === 'code' ? t('errors.code') : undefined}
            />
            <Button
              type="submit"
              size="console"
              icon={ShieldCheck}
              loading={busy}
              disabled={cleanCode(code).length !== 6}
            >
              {t('verify')}
            </Button>
            {!enrolling && (
              <Button
                type="button"
                size="console"
                variant="ghost"
                icon={KeyRound}
                onClick={() => {
                  setError(null);
                  setMode('recovery');
                }}
              >
                {t('lostPhone')}
              </Button>
            )}
          </form>
        )}
        {mode === 'recovery' && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void redeem();
            }}
          >
            <Field
              htmlFor={`${id}-r`}
              label={t('recoveryCode')}
              error={
                error === 'wrongCode'
                  ? t('errors.wrongCode')
                  : error === 'tooMany'
                    ? t('errors.tooMany')
                    : undefined
              }
            >
              <TextInput
                id={`${id}-r`}
                dir="ltr"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={20}
                value={recovery}
                onChange={(e) => setRecovery(e.target.value)}
                className="text-center font-mono uppercase tracking-widest"
                required
              />
            </Field>
            <Button
              type="submit"
              size="console"
              icon={KeyRound}
              loading={busy}
              disabled={recovery.replace(/[^0-9a-z]/gi, '').length !== 10}
            >
              {t('recoveryUse')}
            </Button>
            <Button
              type="button"
              size="console"
              variant="ghost"
              onClick={() => {
                setError(null);
                setMode('code');
              }}
            >
              {t('backToCode')}
            </Button>
          </form>
        )}
        {error === 'failed' && (
          <p role="alert" className="text-label font-semibold text-status-blocked">
            {t('errors.failed')}
          </p>
        )}
      </Card>
    </main>
  );
}
