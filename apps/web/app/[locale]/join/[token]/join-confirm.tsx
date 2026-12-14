'use client';

import { formatInviteCode, type JoinError } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { Hourglass, MapPin, UserCheck, UserPlus } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Illustration } from '@/components/illustrations';
import { Button } from '@/components/ui/button';
import { Card, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link, useRouter } from '@/i18n/navigation';
import { refreshCompanySession } from '@/lib/onboarding';
import { supabaseBrowser } from '@/lib/supabase/client';

type Lookup =
  | { ok: true; kind: 'personal' | 'team'; company: unknown; site: unknown; role: unknown }
  | { ok: false; error: JoinError };

/**
 * تأكيد الانضمام بعد الدخول: اسم الشركة والموقع والدور. الدعوة الشخصية تدخل مباشرة،
 * ورمز الفريق يرسل طلباً ينتظر موافقة المشرف.
 */
export function JoinConfirm({ code }: { code: string }) {
  const t = useTranslations('join');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void supabaseBrowser()
      .rpc('invite_lookup', { p_code: code })
      .then(({ data, error }) => {
        const res = (error ? { ok: false, error: 'invalid_code' } : data) as Lookup;
        if (!res.ok && res.error === 'profile_required')
          return router.replace(`/start/profile?next=${encodeURIComponent(`/join/${code}`)}`);
        setLookup(res);
      });
  }, [code, router]);

  const join = async () => {
    setBusy(true);
    const { data, error } = await supabaseBrowser().rpc('join_with_code', { p_code: code });
    const res = (error ? { ok: false, error: 'invalid_code' } : data) as
      { ok: true; status: 'joined' | 'pending' } | { ok: false; error: JoinError };
    if (!res.ok) {
      setBusy(false);
      return setLookup(res);
    }
    if (res.status === 'pending') {
      setBusy(false);
      return setPending(true);
    }
    await refreshCompanySession();
    router.replace('/m/first-day');
  };

  if (!lookup)
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-32" />
      </div>
    );

  if (!lookup.ok)
    return (
      <div className="flex flex-col gap-6">
        <StateMessage
          illustration={<Illustration name="error" />}
          title={t(`errors.${lookup.error}.title`)}
          body={t(`errors.${lookup.error}.body`)}
        />
        <Link
          href="/start"
          className="inline-flex min-h-touch-min items-center justify-center rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          {t('backToStart')}
        </Link>
      </div>
    );

  const company = lt(lookup.company as LocalizedText, locale);

  if (pending)
    return (
      <div className="flex flex-col items-center gap-5 text-center">
        <Hourglass aria-hidden size={56} className="text-status-pending-approval" />
        <h1 className="text-h1 font-bold">{t('pendingTitle')}</h1>
        <p className="text-body-lg text-text-secondary">{t('pendingBody', { company })}</p>
        <Link
          href="/start"
          className="inline-flex min-h-touch-min items-center justify-center rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
        >
          {t('backToStart')}
        </Link>
      </div>
    );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-h1 font-bold">{t('title', { company })}</h1>
        <p className="font-mono text-label text-text-secondary" dir="ltr">
          {formatInviteCode(code)}
        </p>
      </div>
      <Card className="flex flex-col gap-3 p-4">
        <p className="inline-flex items-center gap-2 text-label">
          <UserCheck aria-hidden size={20} className="shrink-0 text-primary" />
          {t('role', { role: lt(lookup.role as LocalizedText, locale) })}
        </p>
        <p className="inline-flex items-center gap-2 text-label">
          <MapPin aria-hidden size={20} className="shrink-0 text-primary" />
          {t('site', { site: lt(lookup.site as LocalizedText, locale) })}
        </p>
        <p className="text-caption text-text-secondary">
          {lookup.kind === 'personal' ? t('personalNote') : t('teamNote')}
        </p>
      </Card>
      <Button size="primary" fullWidth icon={UserPlus} loading={busy} onClick={join}>
        {lookup.kind === 'personal' ? t('submit') : t('request')}
      </Button>
    </div>
  );
}
