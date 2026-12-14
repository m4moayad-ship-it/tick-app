'use client';

import { INVITE_CODE_LENGTH, inviteCodeFrom, normalizeInviteCode } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { ArrowLeft, Building2, CirclePause, LogOut, QrCode, Ticket, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';
import { JoinStatusBadge, type JoinBadge } from '@/components/join-status';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import { Card, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link, useRouter } from '@/i18n/navigation';
import { signOut } from '@/lib/auth/actions';
import { homeFor } from '@/lib/auth/rules';
import { refreshCompanySession } from '@/lib/onboarding';
import { decodeClaims } from '@/lib/supabase/claims';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useQrScanner } from '@/lib/use-qr-scanner';

interface Request {
  id: string;
  status: string;
  company_name: unknown;
  site_name: unknown;
}

/**
 * "ابدأ" ( معدّل): حساب بلا شركة ينضم لفريق برمز من 6 خانات أو بمسح QR أو بالرابط.
 * الشركات ينشئها مسؤول المنصة بعد التعاقد. وتظهر هنا طلبات الانضمام بانتظار موافقة المشرف.
 */
export default function StartPage() {
  const t = useTranslations('start');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const codeId = useId();
  const [name, setName] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [requests, setRequests] = useState<Request[] | null>(null);
  const [code, setCode] = useState('');
  const [bad, setBad] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [suspended, setSuspended] = useState<string[]>([]);
  // عضويتي موقوفة من مشرفي: الشركة نفسها نشطة
  const [memberSuspended, setMemberSuspended] = useState<string[]>([]);

  const load = useCallback(async () => {
    const db = supabaseBrowser();
    const { data } = await db.auth.getSession();
    const claims = data.session ? decodeClaims(data.session.access_token) : null;
    if (!claims) return router.replace('/login');
    const [{ data: profile }, { data: reqs }, { data: mine }, { data: isAdmin }, { data: paused }] =
      await Promise.all([
        db.from('profiles').select('full_name, onboarded_at').eq('id', claims.sub).maybeSingle(),
        db.rpc('my_join_requests'),
        db
          .from('memberships')
          .select('companies(name, status)')
          .eq('user_id', claims.sub)
          .eq('active', true),
        db.rpc('i_am_platform_admin'),
        db.rpc('my_suspended_companies'),
      ]);
    setMemberSuspended(
      ((paused ?? []) as Array<{ company_name: unknown }>).map((c) =>
        lt(c.company_name as LocalizedText, locale),
      ),
    );
    setPlatformAdmin(Boolean(isAdmin));
    // شركة أوقفها مسؤول المنصة (انتهى العقد): العضوية باقية لكنها لا تدخل الجلسة
    setSuspended([
      ...new Set(
        ((mine ?? []) as Array<{ companies: { name: unknown; status: string } | null }>)
          .filter((m) => m.companies?.status === 'suspended')
          .map((m) => lt(m.companies!.name as LocalizedText, locale)),
      ),
    ]);
    if (!profile?.onboarded_at) return router.replace('/start/profile');
    setName(lt(profile.full_name as LocalizedText, locale));
    setRole(claims.company_id ? (claims.app_role ?? null) : null);
    setRequests((reqs ?? []) as Request[]);
  }, [locale, router]);

  useEffect(() => {
    const id = setTimeout(() => void load(), 0);
    return () => clearTimeout(id);
  }, [load]);

  const go = (raw: string) => {
    const found = inviteCodeFrom(raw, window.location.origin);
    if (!found) return setBad(true);
    router.push(`/join/${found}`);
  };

  const { video, failed } = useQrScanner(scanning, (value) => {
    setScanning(false);
    go(value);
  });

  const openApproved = async () => {
    setBusy('open');
    await refreshCompanySession();
    const { data } = await supabaseBrowser().auth.getSession();
    const claims = data.session ? decodeClaims(data.session.access_token) : null;
    router.replace(claims?.company_id ? '/m/first-day' : '/start');
    setBusy(null);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 py-6">
      <div className="flex items-center justify-between">
        <LogoMark size={40} />
        <LanguageSwitcher />
      </div>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1 font-bold">
          {name ? t('title', { name: name.split(' ')[0]! }) : <Skeleton className="h-9 w-48" />}
        </h1>
        <p className="text-body-lg text-text-secondary">{t('subtitle')}</p>
      </div>

      {requests && requests.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="start-requests">
          <h2 id="start-requests" className="text-h3 font-bold">
            {t('requests')}
          </h2>
          {requests.map((r) => (
            <Card key={r.id} className="flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-label font-semibold">
                    {lt(r.company_name as LocalizedText, locale)}
                  </span>
                  <span className="truncate text-caption text-text-secondary">
                    {lt(r.site_name as LocalizedText, locale)}
                  </span>
                </div>
                <JoinStatusBadge status={r.status as JoinBadge} />
              </div>
              {r.status === 'pending' && (
                <p className="text-caption text-text-secondary">{t('pendingNote')}</p>
              )}
              {r.status === 'pending' && (
                <Button
                  variant="ghost"
                  size="console"
                  icon={X}
                  loading={busy === r.id}
                  onClick={async () => {
                    setBusy(r.id);
                    await supabaseBrowser().rpc('join_request_cancel', { p_request: r.id });
                    setBusy(null);
                    void load();
                  }}
                >
                  {t('cancelRequest')}
                </Button>
              )}
              {r.status === 'approved' && (
                <Button
                  size="field"
                  iconEnd={ArrowLeft}
                  flipIconEnd
                  loading={busy === 'open'}
                  onClick={openApproved}
                >
                  {t('openCompany')}
                </Button>
              )}
            </Card>
          ))}
        </section>
      )}

      <Card className="flex flex-col gap-4 p-4">
        <div className="flex items-center gap-3">
          <Ticket aria-hidden size={28} className="shrink-0 text-primary" />
          <div className="flex flex-col">
            <h2 className="text-h3 font-bold">{t('joinTitle')}</h2>
            <p className="text-caption text-text-secondary">{t('joinBody')}</p>
          </div>
        </div>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            go(code);
          }}
        >
          <Field htmlFor={codeId} label={t('codeLabel')} error={bad ? t('badCode') : undefined}>
            <TextInput
              id={codeId}
              value={code}
              dir="ltr"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={INVITE_CODE_LENGTH + 2}
              placeholder="ABC 23X"
              aria-invalid={bad || undefined}
              aria-describedby={bad ? `${codeId}-error` : undefined}
              className="text-center font-mono text-h2 uppercase tracking-widest"
              onChange={(e) => {
                setCode(e.target.value);
                setBad(false);
              }}
            />
          </Field>
          <Button
            type="submit"
            size="field"
            fullWidth
            disabled={normalizeInviteCode(code).length !== INVITE_CODE_LENGTH}
            iconEnd={ArrowLeft}
            flipIconEnd
          >
            {t('join')}
          </Button>
        </form>
        {scanning && !failed && (
          <video
            ref={video}
            playsInline
            muted
            aria-label={t('scanA11y')}
            className="aspect-square w-full rounded-xl bg-text object-cover"
          />
        )}
        {failed && (
          <p role="alert" className="text-caption font-semibold text-status-blocked">
            {t('cameraFailed')}
          </p>
        )}
        <Button
          variant="secondary"
          size="field"
          fullWidth
          icon={QrCode}
          onClick={() => setScanning((s) => !s)}
        >
          {scanning ? t('stopScan') : t('scan')}
        </Button>
        <p className="text-caption text-text-secondary">{t('linkNote')}</p>
      </Card>

      {suspended.length > 0 && (
        <p
          role="status"
          className="inline-flex items-start gap-2 rounded-xl border border-status-late bg-status-late-subtle p-4 text-label font-semibold text-status-late"
        >
          <CirclePause aria-hidden size={22} className="shrink-0" />
          {t('suspended', {
            company: new Intl.ListFormat(locale, { style: 'narrow' }).format(suspended),
          })}
        </p>
      )}

      {memberSuspended.length > 0 && (
        <p
          role="status"
          className="inline-flex items-start gap-2 rounded-xl border border-status-late bg-status-late-subtle p-4 text-label font-semibold text-status-late"
        >
          <CirclePause aria-hidden size={22} className="shrink-0" />
          {t('memberSuspended', {
            company: new Intl.ListFormat(locale, { style: 'narrow' }).format(memberSuspended),
          })}
        </p>
      )}

      {platformAdmin && (
        <Link
          href="/platform"
          className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 hover:border-border-input"
        >
          <Building2 aria-hidden size={28} className="shrink-0 text-primary" />
          <span className="flex flex-1 flex-col">
            <span className="text-h3 font-bold">{t('platformTitle')}</span>
            <span className="text-caption text-text-secondary">{t('platformBody')}</span>
          </span>
          <ArrowLeft aria-hidden size={22} className="shrink-0 text-text-tertiary ltr:rotate-180" />
        </Link>
      )}

      <div className="mt-auto flex flex-col items-center gap-2 border-t border-border pt-4">
        {role && (
          <Link
            href={homeFor(role)}
            className="inline-flex min-h-touch-min items-center gap-2 rounded-xl px-4 text-label font-semibold text-primary hover:bg-primary-subtle"
          >
            {t('backToApp')}
          </Link>
        )}
        <Button
          variant="ghost"
          size="console"
          icon={LogOut}
          onClick={async () => {
            await signOut();
            router.replace('/login');
          }}
        >
          {t('signOut')}
        </Button>
      </div>
    </main>
  );
}
