'use client';

import {
  INVITE_LIMITS,
  formatInviteCode,
  inviteStatus,
  normalizePhone,
  type InviteKind,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Ban, Copy, QrCode, Share2, Ticket, UserRound, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useId, useState } from 'react';
import { JoinStatusBadge } from '@/components/join-status';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, TextInput } from '@/components/ui/forms';
import { Card, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { normalizeEmail } from '@/lib/auth/rules';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

type Role = Pick<Tables<'roles'>, 'id' | 'key' | 'name'>;
type Invite = Tables<'invites'> & {
  roles: Pick<Tables<'roles'>, 'name'>;
  sites: Pick<Tables<'sites'>, 'name'>;
};

const SELECT = 'min-h-touch-console rounded-lg border border-border-input bg-surface px-3';

/** رابط الدعوة: نفس الرمز في الرابط ورمز QR والكتابة اليدوية. */
function inviteLink(code: string, locale: Locale) {
  return `${window.location.origin}/${locale}/join/${code}`;
}

/**
 * دعوة جديدة: شخصية (لإيميل شخص واحد، يدخل مباشرة بالدور) أو رمز فريق (عدد استخدامات
 * وتاريخ انتهاء، وكل دخول بموافقة المشرف). النتيجة رمز من 6 خانات ورابط ورمز QR.
 */
export function InviteDialog({
  roles,
  sites,
  onClose,
}: {
  roles: Role[];
  sites: Array<Pick<Tables<'sites'>, 'id' | 'name'>>;
  onClose: (created: boolean) => void;
}) {
  const t = useTranslations('invites');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const ids = {
    email: useId(),
    name: useId(),
    phone: useId(),
    uses: useId(),
    days: useId(),
    site: useId(),
    role: useId(),
  };
  const [kind, setKind] = useState<InviteKind>('personal');
  const [site, setSite] = useState('');
  const [role, setRole] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [uses, setUses] = useState<number>(INVITE_LIMITS.teamUses.default);
  const [days, setDays] = useState<number>(INVITE_LIMITS.personalDays.default);
  const [problem, setProblem] = useState<'email' | 'phone' | 'seat_limit' | 'failed' | null>(null);
  const [result, setResult] = useState<{ code: string; link: string; svg: string } | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [busy, setBusy] = useState(false);
  const limits = kind === 'team' ? INVITE_LIMITS.teamDays : INVITE_LIMITS.personalDays;
  // الحوار قد يُفتح قبل تحميل المواقع والأدوار (بعد معالج الشركة): الاختيار الافتراضي يُحسب عند الحاجة
  const siteId = site || sites[0]?.id || '';
  const roleId = role || roles.find((r) => r.key === 'worker')?.id || '';

  const create = async () => {
    setProblem(null);
    const db = supabaseBrowser();
    let res;
    if (kind === 'personal') {
      const e = normalizeEmail(email);
      if (!e) return setProblem('email');
      if (phone.trim() && !normalizePhone(phone)) return setProblem('phone');
      setBusy(true);
      res = await db.rpc('invite_create_personal', {
        p_site: siteId,
        p_role: roleId,
        p_email: e,
        p_name: name,
        p_phone: normalizePhone(phone) ?? '',
        p_days: days,
      });
    } else {
      setBusy(true);
      res = await db.rpc('invite_create_team', {
        p_site: siteId,
        p_role: roleId,
        p_max_uses: uses,
        p_days: days,
      });
    }
    setBusy(false);
    if (res.error || !res.data)
      return setProblem(res.error?.code === '54000' ? 'seat_limit' : 'failed');
    const link = inviteLink(res.data, locale);
    const svg = await QRCode.toString(link, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' });
    setResult({ code: res.data, link, svg });
  };

  const copy = async (what: 'code' | 'link') => {
    await navigator.clipboard.writeText(what === 'code' ? result!.code : result!.link);
    setCopied(what);
  };

  return (
    <Dialog
      open
      onClose={() => onClose(Boolean(result))}
      title={t('title')}
      description={result ? undefined : t('body')}
      closeLabel={tc('close')}
    >
      {!result ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <div role="radiogroup" aria-label={t('kind')} className="grid grid-cols-2 gap-2">
            {(['personal', 'team'] as const).map((k) => {
              const Icon = k === 'personal' ? UserRound : Users;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => {
                    setKind(k);
                    setDays(
                      k === 'team'
                        ? INVITE_LIMITS.teamDays.default
                        : INVITE_LIMITS.personalDays.default,
                    );
                  }}
                  className={cn(
                    'flex flex-col items-start gap-1 rounded-lg border p-3 text-start',
                    kind === k ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                  )}
                >
                  <span className="inline-flex items-center gap-2 text-label font-semibold">
                    <Icon aria-hidden size={18} />
                    {t(`kinds.${k}.title`)}
                  </span>
                  <span className="text-caption text-text-secondary">{t(`kinds.${k}.body`)}</span>
                </button>
              );
            })}
          </div>

          {kind === 'personal' && (
            <>
              <Field
                htmlFor={ids.email}
                label={t('email')}
                hint={t('emailHint')}
                error={problem === 'email' ? t('errors.email') : undefined}
              >
                <TextInput
                  id={ids.email}
                  type="email"
                  dir="ltr"
                  value={email}
                  aria-invalid={problem === 'email' || undefined}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field htmlFor={ids.name} label={t('name')}>
                  <TextInput
                    id={ids.name}
                    value={name}
                    maxLength={80}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Field
                  htmlFor={ids.phone}
                  label={t('phone')}
                  error={problem === 'phone' ? t('errors.phone') : undefined}
                >
                  <TextInput
                    id={ids.phone}
                    type="tel"
                    dir="ltr"
                    value={phone}
                    placeholder="+966 5x xxx xxxx"
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </Field>
              </div>
            </>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor={ids.site} label={t('site')}>
              <select
                id={ids.site}
                value={siteId}
                onChange={(e) => setSite(e.target.value)}
                className={SELECT}
              >
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {lt(s.name as LocalizedText, locale)}
                  </option>
                ))}
              </select>
            </Field>
            <Field htmlFor={ids.role} label={t('role')}>
              <select
                id={ids.role}
                value={roleId}
                onChange={(e) => setRole(e.target.value)}
                className={SELECT}
              >
                {roles
                  .filter((r) => r.key !== 'owner')
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {lt(r.name as LocalizedText, locale)}
                    </option>
                  ))}
              </select>
            </Field>
            {kind === 'team' && (
              <Field htmlFor={ids.uses} label={t('uses')}>
                <TextInput
                  id={ids.uses}
                  type="number"
                  min={INVITE_LIMITS.teamUses.min}
                  max={INVITE_LIMITS.teamUses.max}
                  value={uses}
                  onChange={(e) => setUses(Number(e.target.value))}
                  required
                />
              </Field>
            )}
            <Field htmlFor={ids.days} label={t('days')} hint={t('daysHint', { max: limits.max })}>
              <TextInput
                id={ids.days}
                type="number"
                min={limits.min}
                max={limits.max}
                value={days}
                onChange={(e) => setDays(Number(e.target.value))}
                required
              />
            </Field>
          </div>
          {kind === 'team' && <p className="text-caption text-text-secondary">{t('teamNote')}</p>}
          {(problem === 'failed' || problem === 'seat_limit') && (
            <p role="alert" className="text-label font-semibold text-status-blocked">
              {t(`errors.${problem}`)}
            </p>
          )}
          <Button
            type="submit"
            size="console"
            icon={QrCode}
            loading={busy}
            disabled={!siteId || !roleId}
          >
            {t('create')}
          </Button>
        </form>
      ) : (
        <div className="flex flex-col items-center gap-4 text-center">
          <p
            className="font-mono text-display font-bold tracking-widest"
            dir="ltr"
            aria-label={t('codeA11y', { code: result.code.split('').join(' ') })}
          >
            {formatInviteCode(result.code)}
          </p>
          {/* رمز QR مولّد محلياً من الرابط (خلفيته البيضاء وهامشه من المكتبة نفسها ليُقرأ في الوضع الداكن) */}
          <div
            role="img"
            aria-label={t('qrA11y')}
            className="w-56 overflow-hidden rounded-xl [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: result.svg }}
          />
          <p className="text-label text-text-secondary">
            {kind === 'personal' ? t('readyPersonal') : t('readyTeam')}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="console" variant="secondary" icon={Copy} onClick={() => copy('code')}>
              {copied === 'code' ? t('copied') : t('copyCode')}
            </Button>
            <Button size="console" variant="secondary" icon={Copy} onClick={() => copy('link')}>
              {copied === 'link' ? t('copied') : t('copyLink')}
            </Button>
            {'share' in navigator && (
              <Button
                size="console"
                variant="secondary"
                icon={Share2}
                onClick={() =>
                  navigator
                    .share({
                      title: t('shareTitle'),
                      text: t('shareText', { code: formatInviteCode(result.code) }),
                      url: result.link,
                    })
                    .catch(() => undefined)
                }
              >
                {t('share')}
              </Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** الدعوات: الحالة (لون + أيقونة + نص)، الاستخدامات، الانتهاء، والإلغاء. */
export function InvitesList({ companyId, version }: { companyId: string; version: number }) {
  const t = useTranslations('invites');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const list = useDb<Invite[]>(
    `invites:${companyId}:${version}`,
    (db) =>
      db
        .from('invites')
        .select('*, roles(name), sites(name)')
        .not('code', 'is', null)
        .order('created_at', { ascending: false })
        .limit(100) as never,
  );
  const [busy, setBusy] = useState<string | null>(null);

  if (!list.data) return <Skeleton className="h-32" />;
  if (!list.data.length)
    return (
      <Card className="flex items-center gap-3 p-4 text-text-secondary">
        <Ticket aria-hidden size={24} />
        {t('none')}
      </Card>
    );

  return (
    <ul className="flex flex-col gap-2">
      {list.data.map((inv) => {
        const status = inviteStatus(inv as never);
        return (
          <li key={inv.id}>
            <Card className="flex flex-wrap items-center gap-3 p-3">
              <span className="font-mono text-card-title font-bold" dir="ltr">
                {formatInviteCode(inv.code!)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-label font-semibold">
                  {inv.kind === 'personal'
                    ? (inv.email ?? '')
                    : t('teamLabel', { uses: inv.uses, max: inv.max_uses ?? 0 })}
                </span>
                <span className="truncate text-caption text-text-secondary">
                  {t('line', {
                    role: lt(inv.roles.name as LocalizedText, locale),
                    site: lt(inv.sites.name as LocalizedText, locale),
                    date: fmt.date(inv.expires_at),
                  })}
                </span>
              </span>
              <JoinStatusBadge status={status} />
              {status === 'active' && (
                <Button
                  size="compact"
                  variant="ghost"
                  icon={Ban}
                  loading={busy === inv.id}
                  onClick={async () => {
                    setBusy(inv.id);
                    await supabaseBrowser().rpc('invite_revoke', { p_invite: inv.id });
                    setBusy(null);
                    list.reload();
                  }}
                >
                  {t('revoke')}
                </Button>
              )}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
