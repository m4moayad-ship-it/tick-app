'use client';

import {
  Copy,
  KeyRound,
  Plus,
  Printer,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { CodeInput, cleanCode, EnrollPanel } from '@/components/platform/mfa-gate';
import { SecurityWarnings } from '@/components/platform/security-warnings';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { useFmt } from '@/lib/format';
import type { SecurityStatus } from '@/lib/platform';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

const MAX_DEVICES = 5;

/**
 * الأمان: أجهزة المصادقة (إضافة جهاز ثانٍ وحذف القديم) والرموز الاحتياطية.
 * الرموز تُعرض مرة واحدة فقط بعد إنشائها، ولا تُقرأ من القاعدة بعدها.
 */
export default function PlatformSecurityPage() {
  const t = useTranslations('platform.security');
  const status = useDb<SecurityStatus>(
    'platform-security',
    (db) => db.rpc('platform_security_status') as never,
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const s = status.data;

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      {msg && (
        <p
          role={msg.ok ? 'status' : 'alert'}
          className={
            msg.ok
              ? 'text-label font-semibold text-status-ready'
              : 'text-label font-semibold text-status-blocked'
          }
        >
          {msg.text}
        </p>
      )}
      {s && <SecurityWarnings status={s} />}
      <div className="grid gap-6 lg:grid-cols-2">
        <Devices status={s} reload={status.reload} onMessage={setMsg} />
        <Codes status={s} reload={status.reload} />
      </div>
    </>
  );
}

function Devices({
  status,
  reload,
  onMessage,
}: {
  status: SecurityStatus | null;
  reload: () => void;
  onMessage: (m: { ok: boolean; text: string } | null) => void;
}) {
  const t = useTranslations('platform.security');
  const m = useTranslations('platform.mfa');
  const fmt = useFmt();
  const ids = { name: useId(), code: useId() };
  const [adding, setAdding] = useState<null | {
    name: string;
    factor?: { id: string; qr: string; secret: string };
  }>(null);
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function start() {
    if (!adding?.name.trim()) return;
    setBusy(true);
    onMessage(null);
    const db = supabaseBrowser();
    // ربط لم يكتمل سابقاً يُحذف أولاً
    const { data: list } = await db.auth.mfa.listFactors();
    for (const f of list?.all.filter((x) => x.factor_type === 'totp' && x.status !== 'verified') ??
      [])
      await db.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await db.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: adding.name.trim(),
    });
    setBusy(false);
    if (error || !data) {
      onMessage({
        ok: false,
        text: /friendly name|already exists/i.test(error?.message ?? '')
          ? t('nameTaken')
          : m('errors.failed'),
      });
      return;
    }
    setAdding({
      ...adding,
      factor: { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret },
    });
  }

  async function verify() {
    if (!adding?.factor) return;
    setBusy(true);
    setCodeError(false);
    const db = supabaseBrowser();
    const { error } = await db.auth.mfa.challengeAndVerify({
      factorId: adding.factor.id,
      code: cleanCode(code),
    });
    setBusy(false);
    if (error) return setCodeError(true);
    setAdding(null);
    setCode('');
    onMessage({ ok: true, text: t('added') });
    reload(); // platform_security_status يسجّل الجهاز الجديد في سجل المنصة
  }

  async function remove(id: string, name: string) {
    if (!window.confirm(t('removeConfirm', { name }))) return;
    const { error } = await supabaseBrowser().rpc('platform_factor_remove', { p_factor: id });
    onMessage(
      error
        ? {
            ok: false,
            text: /last_factor/.test(error.message) ? t('lastDevice') : m('errors.failed'),
          }
        : { ok: true, text: t('removed') },
    );
    reload();
  }

  const factors = status?.factors ?? [];
  return (
    <Card as="section" aria-labelledby="devices" className="flex flex-col gap-4 p-5">
      <SectionTitle id="devices">{t('devices')}</SectionTitle>
      <p className="text-body text-text-secondary">{t('devicesBody')}</p>
      {!status ? (
        <Skeleton className="h-24" />
      ) : (
        <ul className="flex flex-col divide-y divide-border" data-testid="devices">
          {factors.map((f) => (
            <li key={f.id} className="flex min-h-touch-console items-center gap-3 py-2">
              <Smartphone aria-hidden size={20} className="shrink-0 text-primary" />
              <span className="flex flex-1 flex-col">
                <span className="text-label font-semibold">{f.name ?? 'Tick'}</span>
                <span className="text-caption text-text-secondary">
                  {t('deviceAdded', { date: fmt.date(f.created_at) })}
                </span>
              </span>
              <Button
                size="compact"
                variant="ghost"
                icon={Trash2}
                disabled={factors.length < 2}
                disabledReason={factors.length < 2 ? t('lastDevice') : undefined}
                onClick={() => void remove(f.id, f.name ?? 'Tick')}
              >
                {t('remove')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {status && !adding && (
        <Button
          size="console"
          variant="secondary"
          icon={Plus}
          className="self-start"
          disabled={factors.length >= MAX_DEVICES}
          disabledReason={factors.length >= MAX_DEVICES ? t('maxDevices') : undefined}
          onClick={() => {
            onMessage(null);
            setAdding({ name: '' });
          }}
        >
          {t('addDevice')}
        </Button>
      )}
      {adding && !adding.factor && (
        <form
          className="flex flex-col gap-3 rounded-lg border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <Field htmlFor={ids.name} label={t('deviceName')}>
            <TextInput
              id={ids.name}
              maxLength={40}
              value={adding.name}
              placeholder={t('deviceNamePlaceholder')}
              onChange={(e) => setAdding({ name: e.target.value })}
              required
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="console" icon={Plus} loading={busy}>
              {t('addDevice')}
            </Button>
            <Button type="button" size="console" variant="ghost" onClick={() => setAdding(null)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      )}
      {adding?.factor && (
        <form
          className="flex flex-col gap-3 rounded-lg border border-border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <p className="text-label">{t('addScan')}</p>
          <EnrollPanel factor={adding.factor} />
          <CodeInput
            id={ids.code}
            value={code}
            onChange={setCode}
            label={m('code')}
            error={codeError ? m('errors.code') : undefined}
          />
          <Button
            type="submit"
            size="console"
            icon={ShieldCheck}
            loading={busy}
            disabled={cleanCode(code).length !== 6}
          >
            {t('addVerify')}
          </Button>
        </form>
      )}
    </Card>
  );
}

function Codes({ status, reload }: { status: SecurityStatus | null; reload: () => void }) {
  const t = useTranslations('platform.security');
  const m = useTranslations('platform.mfa');
  const fmt = useFmt();
  const [shown, setShown] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function generate() {
    if (status?.codes_created_at && !window.confirm(t('regenerateConfirm'))) return;
    setBusy(true);
    setFailed(false);
    const { data, error } = await supabaseBrowser().rpc('platform_recovery_generate');
    setBusy(false);
    if (error || !data) return setFailed(true);
    setShown(data as string[]);
    setCopied(false);
    reload();
  }

  return (
    <Card as="section" aria-labelledby="codes" className="flex flex-col gap-4 p-5">
      <SectionTitle id="codes">{t('codes')}</SectionTitle>
      <p className="text-body text-text-secondary">{t('codesBody')}</p>
      {!status ? (
        <Skeleton className="h-24" />
      ) : (
        <p className="inline-flex items-center gap-2 text-label font-semibold">
          <KeyRound aria-hidden size={18} className="text-primary" />
          {status.codes_created_at
            ? `${t('codesLeft', { count: status.codes_left })} · ${t('codesCreated', { date: fmt.date(status.codes_created_at) })}`
            : t('codesNone')}
        </p>
      )}
      {shown && (
        <div
          className="flex flex-col gap-3 rounded-lg border-2 border-primary p-4"
          data-testid="recovery-codes"
        >
          <p role="status" className="text-label font-bold text-primary">
            {t('shownOnce')}
          </p>
          <ol dir="ltr" className="grid grid-cols-2 gap-2 font-mono text-label tabular-nums">
            {shown.map((c) => (
              <li key={c} className="rounded-md bg-bg px-3 py-2 text-center">
                {c}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button
              size="compact"
              variant="secondary"
              icon={Copy}
              onClick={() => {
                void navigator.clipboard?.writeText(shown.join('\n')).then(() => setCopied(true));
              }}
            >
              {copied ? t('copied') : t('copy')}
            </Button>
            <Button
              size="compact"
              variant="secondary"
              icon={Printer}
              onClick={() => window.print()}
            >
              {t('print')}
            </Button>
            <Button size="compact" icon={ShieldCheck} onClick={() => setShown(null)}>
              {t('saved')}
            </Button>
          </div>
        </div>
      )}
      {status && !shown && (
        <Button
          size="console"
          variant={status.codes_created_at ? 'secondary' : 'primary'}
          icon={status.codes_created_at ? RefreshCw : KeyRound}
          className="self-start"
          loading={busy}
          onClick={() => void generate()}
        >
          {status.codes_created_at ? t('regenerate') : t('generate')}
        </Button>
      )}
      {failed && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {m('errors.failed')}
        </p>
      )}
    </Card>
  );
}
