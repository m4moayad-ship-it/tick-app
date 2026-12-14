'use client';

import { bytesParts, capacityLevel, type Level } from '@tick/domain';
import {
  CircleAlert,
  CircleCheck,
  CirclePause,
  Info,
  type LucideIcon,
  ShieldAlert,
  Siren,
  TriangleAlert,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, PasswordInput, TextArea } from '@/components/ui/forms';
import { useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { refreshCompanySession } from '@/lib/onboarding';
import { platformError, type PlatformErrorKey } from '@/lib/platform';
import { supabaseBrowser } from '@/lib/supabase/client';

/** حالة الشركة: لون + أيقونة + نص */
export function CompanyStatus({ status }: { status: 'active' | 'suspended' }) {
  const t = useTranslations('platform.status');
  const active = status === 'active';
  const Icon = active ? CircleCheck : CirclePause;
  return (
    <span
      className={cn(
        'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-caption font-semibold',
        active
          ? 'bg-badge-ready-bg text-badge-ready-fg'
          : 'bg-badge-cancelled-bg text-badge-cancelled-fg',
      )}
    >
      <Icon aria-hidden size={16} />
      {t(status)}
    </span>
  );
}

const LEVEL: Record<Level | 'ok', { icon: LucideIcon; text: string; bg: string }> = {
  critical: { icon: CircleAlert, text: 'text-status-blocked', bg: 'bg-status-blocked' },
  warning: { icon: TriangleAlert, text: 'text-status-checking', bg: 'bg-status-checking' },
  info: { icon: Info, text: 'text-status-in-progress', bg: 'bg-status-in-progress' },
  ok: { icon: CircleCheck, text: 'text-status-ready', bg: 'bg-status-ready' },
};

export function LevelTag({ level }: { level: Level | 'ok' }) {
  const t = useTranslations('platform.level');
  const { icon: Icon, text } = LEVEL[level];
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-1.5 text-caption font-bold', text)}>
      <Icon aria-hidden size={18} />
      {t(level)}
    </span>
  );
}

export function useBytes() {
  const t = useTranslations('platform');
  return (n: number) => {
    const { value, unit } = bytesParts(n);
    return t('bytes', { value, unit });
  };
}

/** عداد السعة: شريط بلون المستوى + أيقونة + نص (تحذير عند 70% وخطر عند 90%) */
export function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const t = useTranslations('platform.overview');
  const bytes = useBytes();
  const level = capacityLevel(used, limit);
  const pct = Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-label font-semibold">{label}</span>
        <LevelTag level={level} />
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-3 overflow-hidden rounded-full bg-bg"
      >
        <div className={cn('h-full rounded-full', LEVEL[level].bg)} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-caption tabular-nums text-text-secondary">
        {pct}% · {t('usage', { used: bytes(used), limit: bytes(limit) })}
      </span>
    </div>
  );
}

/**
 * الدخول للشركة: حسب إعدادها، أو طوارئ بسبب مكتوب وتأكيد كلمة السر.
 * الدخول يحدّث رمز الجلسة ثم يفتح لوحة الشركة.
 */
export function useEnterCompany() {
  const router = useRouter();
  return async (company: string, emergency?: { reason: string; password: string }) => {
    const db = supabaseBrowser();
    if (emergency) {
      const { data, error } = await db.rpc('platform_reauth', { p_password: emergency.password });
      if (error) return platformError(error);
      const r = data as { ok: boolean; error?: string };
      if (!r.ok)
        return (
          {
            wrong_password: 'wrongPassword',
            too_many: 'tooMany',
            no_password: 'noPassword',
          } as const
        )[r.error as 'wrong_password'] as PlatformErrorKey;
    }
    const { error } = await db.rpc('platform_enter_company', {
      p_company: company,
      p_reason: emergency?.reason,
      p_emergency: Boolean(emergency),
    });
    if (error) return platformError(error);
    await refreshCompanySession();
    router.replace('/console/overview');
    return null;
  };
}

/** دخول الطوارئ: سبب إلزامي وكلمة السر. لا تنبيه للشركة، لكنه يُسجّل في سجلها ولا يُحذف. */
export function EmergencyDialog({
  companyName,
  onClose,
  onEnter,
}: {
  companyName: string;
  onClose: () => void;
  onEnter: (reason: string, password: string) => Promise<PlatformErrorKey | null>;
}) {
  const t = useTranslations('platform');
  const tl = useTranslations('login');
  const ids = { reason: useId(), password: useId() };
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<PlatformErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('emergencyTitle')}
      description={companyName}
      closeLabel={t('close')}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const problem = await onEnter(reason.trim(), password);
          setBusy(false);
          if (problem) setError(problem);
        }}
      >
        <p className="inline-flex items-start gap-2 text-label text-status-late">
          <ShieldAlert aria-hidden size={20} className="mt-0.5 shrink-0" />
          {t('emergencyNote')}
        </p>
        <Field htmlFor={ids.reason} label={t('reason')} hint={t('reasonHint')}>
          <TextArea
            id={ids.reason}
            rows={3}
            maxLength={500}
            value={reason}
            aria-describedby={`${ids.reason}-hint`}
            onChange={(e) => setReason(e.target.value)}
            required
          />
        </Field>
        <Field htmlFor={ids.password} label={t('password')} hint={t('passwordHint')}>
          <PasswordInput
            id={ids.password}
            autoComplete="current-password"
            showLabel={tl('showPassword')}
            hideLabel={tl('hidePassword')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </Field>
        {error && (
          <p role="alert" className="text-label font-semibold text-status-blocked">
            {t(`errors.${error}`)}
          </p>
        )}
        <Button
          type="submit"
          size="console"
          variant="danger"
          icon={Siren}
          loading={busy}
          disabled={reason.trim().length < 5 || !password}
        >
          {t('emergencyEnter')}
        </Button>
      </form>
    </Dialog>
  );
}
