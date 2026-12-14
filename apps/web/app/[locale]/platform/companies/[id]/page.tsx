'use client';

import { formatInviteCode, riyadhDay, type BusinessType } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  ArrowRight,
  Ban,
  CircleCheck,
  CirclePause,
  Copy,
  Download,
  LogIn,
  Save,
  ShieldAlert,
  Siren,
  UserPlus,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { BarChart } from '@/components/console/charts';
import { Illustration } from '@/components/illustrations';
import { CompanyStatus, EmergencyDialog, useEnterCompany } from '@/components/platform/bits';
import { InviteManager } from '@/components/platform/invite-manager';
import { SetupAccessCard } from '@/components/platform/setup-access';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Switch, TextArea, TextInput } from '@/components/ui/forms';
import { Card, KeyValue, SectionTitle, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { normalizeEmail } from '@/lib/auth/rules';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import {
  companyExportXlsx,
  exportFileName,
  platformError,
  type PlatformErrorKey,
} from '@/lib/platform';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';
import { MODULE_KEYS, RETENTION_DEFAULTS, retentionValid, type ModuleKey } from '@tick/domain';
import { download } from '@/lib/xlsx';

const MODULES = MODULE_KEYS;
const TABS = ['overview', 'members', 'settings', 'contract', 'visits', 'data'] as const;
type Tab = (typeof TABS)[number];

interface Contract {
  starts_on: string | null;
  ends_on: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  monthly_value: number | null;
  notes: string | null;
  auto_suspend: boolean;
  grace_days: number;
}

interface Detail {
  id: string;
  name: LocalizedText;
  business_type: BusinessType;
  status: 'active' | 'suspended';
  seat_limit: number | null;
  seats_used: number;
  data_access: 'always' | 'on_request';
  created_at: string;
  can_read: boolean;
  access_until: string | null;
  modules: Partial<Record<ModuleKey, boolean>>;
  sites: number;
  templates: number;
  last_activity: string | null;
  contract: Contract | null;
  days: Array<{ day: string; active: number; tasks: number; done: number }>;
  roles: Array<{ key: string; name: LocalizedText; count: number }>;
  members: Array<{
    name: LocalizedText;
    email: string | null;
    role: LocalizedText;
    role_key: string;
    site: LocalizedText;
    active: boolean;
    joined: string;
  }>;
  invites: Array<{
    id: string;
    email: string;
    name: LocalizedText | null;
    role: LocalizedText;
    code: string;
    expires_at: string;
  }>;
  visits: Array<{
    at: string;
    summary: LocalizedText;
    emergency: boolean;
    reason: string | null;
    until: string | null;
    actor: LocalizedText | null;
  }>;
}

/** صفحة الشركة: نظرة، الأعضاء والدعوات، الإعدادات، العقد، سجل دخولك، والبيانات. */
export default function PlatformCompanyPage() {
  const t = useTranslations('platform');
  const tw = useTranslations('wizard');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const { id } = useParams<{ id: string }>();
  const enter = useEnterCompany();
  const detail = useDb<Detail>(
    `platform-company:${id}`,
    (db) => db.rpc('platform_company', { p_company: id }) as never,
  );
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlatformErrorKey | null>(null);
  const [inviting, setInviting] = useState(false);
  const [emergency, setEmergency] = useState(false);

  if (detail.error)
    return (
      <StateMessage
        illustration={<Illustration name="error" />}
        title={t('company.notFound')}
        action={
          <Link href="/platform/companies" className="text-label font-semibold text-primary">
            {t('company.back')}
          </Link>
        }
      />
    );
  const c = detail.data;
  if (!c)
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 rounded-lg" />
      </div>
    );
  const name = lt(c.name, locale);

  return (
    <>
      <Link
        href="/platform/companies"
        className="inline-flex min-h-touch-console w-fit items-center gap-2 text-label font-semibold text-text-secondary hover:text-text"
      >
        <ArrowRight aria-hidden size={18} className="ltr:-scale-x-100" />
        {t('company.back')}
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {name}
            <CompanyStatus status={c.status} />
          </span>
        }
        description={`${tw(`types.${c.business_type}`)} · ${t(`access.${c.data_access}`)}${
          c.access_until
            ? ` · ${t('accessUntil', { date: fmt.date(c.access_until), time: fmt.time(c.access_until) })}`
            : ''
        }`}
        actions={
          <>
            <Button
              size="console"
              icon={LogIn}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                setError(await enter(c.id));
                setBusy(false);
              }}
            >
              {t('enter')}
            </Button>
            <Button
              size="console"
              variant="secondary"
              icon={Siren}
              onClick={() => setEmergency(true)}
            >
              {t('emergency')}
            </Button>
            <Button
              size="console"
              variant="secondary"
              icon={UserPlus}
              onClick={() => setInviting(true)}
            >
              {t('inviteManager')}
            </Button>
          </>
        }
      />
      {error && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(`errors.${error}`)}
        </p>
      )}

      <SetupAccessCard companyId={c.id} onChange={detail.reload} />

      <div
        role="tablist"
        aria-label={t('company.tabs.label')}
        className="flex gap-1 overflow-x-auto border-b border-border"
      >
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`tab-${k}`}
            aria-selected={tab === k}
            aria-controls={`panel-${k}`}
            onClick={() => setTab(k)}
            className={cn(
              'min-h-touch-console shrink-0 border-b-2 px-3 text-label font-semibold transition-colors duration-fast',
              tab === k
                ? 'border-primary text-primary'
                : 'border-transparent text-text-secondary hover:text-text',
            )}
          >
            {t(`company.tabs.${k}`)}
          </button>
        ))}
      </div>

      <section
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className="flex flex-col gap-6"
      >
        {tab === 'overview' && <OverviewTab c={c} />}
        {tab === 'members' && (
          <MembersTab c={c} onChange={detail.reload} onInvite={() => setInviting(true)} />
        )}
        {tab === 'settings' && <SettingsTab c={c} onChange={detail.reload} />}
        {tab === 'contract' && <ContractTab c={c} onChange={detail.reload} />}
        {tab === 'visits' && <VisitsTab c={c} />}
        {tab === 'data' && <DataTab c={c} />}
      </section>

      {inviting && (
        <Dialog
          open
          onClose={() => {
            setInviting(false);
            detail.reload();
          }}
          title={t('inviteManager')}
          description={name}
          closeLabel={t('close')}
        >
          <InviteManager companyId={c.id} />
        </Dialog>
      )}
      {emergency && (
        <EmergencyDialog
          companyName={name}
          onClose={() => setEmergency(false)}
          onEnter={(reason, password) => enter(c.id, { reason, password })}
        />
      )}
    </>
  );
}

function OverviewTab({ c }: { c: Detail }) {
  const t = useTranslations('platform');
  const fmt = useFmt();
  const now = new Date();
  const label = (d: string) => fmt.date(`${d}T12:00:00Z`).replace(/\s?\d{4}$/, '');
  return (
    <>
      <Card className="grid grid-cols-2 gap-4 p-4 md:grid-cols-4">
        <dl className="contents">
          <KeyValue
            label={t('seatLimit')}
            value={
              c.seat_limit === null
                ? t('seatsNoLimit', { used: c.seats_used })
                : t('seats', { used: c.seats_used, limit: c.seat_limit })
            }
          />
          <KeyValue label={t('company.sites')} value={fmt.number(c.sites)} />
          <KeyValue label={t('company.templates')} value={fmt.number(c.templates)} />
          <KeyValue
            label={t('company.lastActivity')}
            value={c.last_activity ? fmt.ago(c.last_activity, now) : t('companies.never')}
          />
          <KeyValue label={t('company.created')} value={fmt.date(c.created_at)} />
        </dl>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4">
          <SectionTitle>{t('company.chartTasks')}</SectionTitle>
          <BarChart
            caption={t('company.chartTasks')}
            data={c.days.map((d) => ({
              label: label(d.day),
              values: { done: d.done, open: Math.max(0, d.tasks - d.done) },
            }))}
            series={[
              { key: 'done', label: t('company.series.done'), color: 'bg-status-ready' },
              { key: 'open', label: t('company.series.tasks'), color: 'bg-status-new' },
            ]}
          />
        </Card>
        <Card className="flex flex-col gap-3 p-4">
          <SectionTitle>{t('company.chartActive')}</SectionTitle>
          <BarChart
            caption={t('company.chartActive')}
            data={c.days.map((d) => ({ label: label(d.day), values: { active: d.active } }))}
            series={[
              { key: 'active', label: t('company.series.active'), color: 'bg-status-in-progress' },
            ]}
          />
        </Card>
      </div>
    </>
  );
}

function MembersTab({
  c,
  onChange,
  onInvite,
}: {
  c: Detail;
  onChange: () => void;
  onInvite: () => void;
}) {
  const t = useTranslations('platform');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const resend = async (inviteId: string) => {
    setBusy(inviteId);
    const { data, error } = await supabaseBrowser().rpc('platform_invite_resend', {
      p_invite: inviteId,
    });
    setBusy(null);
    if (error || !data) return setNote(t(`errors.${platformError(error)}`));
    await navigator.clipboard
      ?.writeText(`${window.location.origin}/${locale}/join/${data}`)
      .catch(() => {});
    setNote(t('company.resent'));
    onChange();
  };
  const cancel = async (inviteId: string) => {
    setBusy(inviteId);
    const { error } = await supabaseBrowser().rpc('platform_invite_cancel', { p_invite: inviteId });
    setBusy(null);
    if (error) return setNote(t(`errors.${platformError(error)}`));
    onChange();
  };

  return (
    <>
      <Card className="flex flex-col gap-3 p-4">
        <SectionTitle>{t('company.roles')}</SectionTitle>
        <ul className="flex flex-wrap gap-2">
          {c.roles.map((r) => (
            <li key={r.key} className="rounded-full bg-bg px-3 py-1 text-label">
              {lt(r.name, locale)} ·{' '}
              <span className="font-bold tabular-nums">{fmt.number(r.count)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="flex flex-col gap-3 p-4">
        <SectionTitle count={c.members.length}>{t('company.members')}</SectionTitle>
        {!c.can_read && (
          <p className="inline-flex items-start gap-2 text-caption text-text-secondary">
            <ShieldAlert aria-hidden size={18} className="shrink-0" />
            {t('company.managersOnly')}
          </p>
        )}
        {c.members.length === 0 ? (
          <p className="text-body text-text-secondary">{t('company.noMembers')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {c.members.map((m, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{lt(m.name, locale)}</span>
                  {m.email && (
                    <span
                      dir="ltr"
                      className="truncate text-start text-caption text-text-secondary"
                    >
                      {m.email}
                    </span>
                  )}
                </span>
                <span className="text-label">{lt(m.role, locale)}</span>
                <span className="text-caption text-text-secondary">{lt(m.site, locale)}</span>
                {!m.active && (
                  <span className="inline-flex items-center gap-1 text-caption font-semibold text-status-cancelled">
                    <Ban aria-hidden size={14} />
                    {t('company.memberInactive')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card className="flex flex-col gap-3 p-4">
        <SectionTitle
          count={c.invites.length}
          action={
            <Button size="compact" variant="secondary" icon={UserPlus} onClick={onInvite}>
              {t('inviteManager')}
            </Button>
          }
        >
          {t('company.invites')}
        </SectionTitle>
        {note && (
          <p role="status" className="text-label font-semibold text-status-ready">
            {note}
          </p>
        )}
        {c.invites.length === 0 ? (
          <p className="text-body text-text-secondary">{t('company.noInvites')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {c.invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span dir="ltr" className="truncate text-start font-semibold">
                    {i.email}
                  </span>
                  <span className="text-caption text-text-secondary">
                    <span dir="ltr" className="font-mono">
                      {formatInviteCode(i.code)}
                    </span>{' '}
                    · {t('company.inviteExpires', { date: fmt.date(i.expires_at) })}
                  </span>
                </span>
                <Button
                  size="compact"
                  variant="secondary"
                  icon={Copy}
                  loading={busy === i.id}
                  onClick={() => resend(i.id)}
                >
                  {t('company.resend')}
                </Button>
                <Button size="compact" variant="ghost" icon={Ban} onClick={() => cancel(i.id)}>
                  {t('company.cancelInvite')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function SettingsTab({ c, onChange }: { c: Detail; onChange: () => void }) {
  const t = useTranslations('platform');
  const id = useId();
  const [seats, setSeats] = useState(c.seat_limit === null ? '' : String(c.seat_limit));
  const [modules, setModules] = useState<Record<ModuleKey, boolean>>(
    Object.fromEntries(MODULES.map((m) => [m, c.modules[m] !== false])) as Record<
      ModuleKey,
      boolean
    >,
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const save = async (status: Detail['status']) => {
    const limit = seats.trim() === '' ? null : Number(seats);
    if (limit !== null && !(Number.isInteger(limit) && limit >= 1))
      return setMsg({ ok: false, text: t('errors.seats') });
    setBusy(status === c.status ? 'seats' : 'status');
    const { error } = await supabaseBrowser().rpc('platform_set_company', {
      p_company: c.id,
      p_seat_limit: limit as number,
      p_status: status,
    });
    setBusy(null);
    setMsg(
      error
        ? { ok: false, text: t(`errors.${platformError(error)}`) }
        : { ok: true, text: t('company.saved') },
    );
    if (!error) onChange();
  };

  return (
    <>
      <Card className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-48 flex-1">
            <Field htmlFor={id} label={t('seatLimit')}>
              <TextInput
                id={id}
                type="number"
                min={1}
                inputMode="numeric"
                placeholder={t('noLimit')}
                value={seats}
                onChange={(e) => setSeats(e.target.value)}
              />
            </Field>
          </div>
          <Button
            size="console"
            variant="secondary"
            icon={Save}
            loading={busy === 'seats'}
            onClick={() => save(c.status)}
          >
            {t('save')}
          </Button>
          <Button
            size="console"
            variant={c.status === 'active' ? 'danger' : 'primary'}
            icon={c.status === 'active' ? CirclePause : CircleCheck}
            loading={busy === 'status'}
            onClick={() => save(c.status === 'active' ? 'suspended' : 'active')}
          >
            {c.status === 'active' ? t('suspend') : t('reactivate')}
          </Button>
        </div>
        {msg && (
          <p
            role={msg.ok ? 'status' : 'alert'}
            className={cn(
              'text-label font-semibold',
              msg.ok ? 'text-status-ready' : 'text-status-blocked',
            )}
          >
            {msg.text}
          </p>
        )}
      </Card>
      <Card className="flex flex-col gap-2 p-4">
        <SectionTitle>{t('company.modules')}</SectionTitle>
        {MODULES.map((m) => (
          <Switch
            key={m}
            label={t(`company.moduleNames.${m}`)}
            checked={modules[m]}
            onChange={(v) => setModules({ ...modules, [m]: v })}
          />
        ))}
        <Button
          size="console"
          variant="secondary"
          icon={Save}
          className="self-start"
          loading={busy === 'modules'}
          onClick={async () => {
            setBusy('modules');
            const { error } = await supabaseBrowser().rpc('platform_set_modules', {
              p_company: c.id,
              p_modules: modules,
            });
            setBusy(null);
            setMsg(
              error
                ? { ok: false, text: t(`errors.${platformError(error)}`) }
                : { ok: true, text: t('company.saved') },
            );
            if (!error) onChange();
          }}
        >
          {t('company.saveModules')}
        </Button>
      </Card>
      <RetentionCard company={c.id} />
      <Card className="flex flex-col gap-1 p-4">
        <SectionTitle>{t('company.accessMode')}</SectionTitle>
        <p className="text-body font-semibold">{t(`access.${c.data_access}`)}</p>
        <p className="text-caption text-text-secondary">{t('company.accessHint')}</p>
      </Card>
    </>
  );
}

function ContractTab({ c, onChange }: { c: Detail; onChange: () => void }) {
  const t = useTranslations('platform.contract');
  const tp = useTranslations('platform');
  const k = c.contract;
  const [f, setF] = useState({
    starts: k?.starts_on ?? '',
    ends: k?.ends_on ?? '',
    seats: c.seat_limit === null ? '' : String(c.seat_limit),
    name: k?.contact_name ?? '',
    phone: k?.contact_phone ?? '',
    email: k?.contact_email ?? '',
    monthly:
      k?.monthly_value === null || k?.monthly_value === undefined ? '' : String(k.monthly_value),
    notes: k?.notes ?? '',
    auto: k?.auto_suspend ?? false,
    grace: String(k?.grace_days ?? 7),
  });
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [key]: e.target.value });

  const row = (key: keyof typeof f, label: string, input: ReactNode, hint?: string) => (
    <Field htmlFor={`contract-${key}`} label={label} hint={hint}>
      {input}
    </Field>
  );

  return (
    <Card className="p-4">
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaved(false);
          const seats = f.seats.trim() === '' ? null : Number(f.seats);
          const grace = Number(f.grace);
          const monthly = f.monthly.trim() === '' ? null : Number(f.monthly);
          const phone = f.phone.replace(/[\s()-]/g, '');
          const email = f.email.trim() ? normalizeEmail(f.email) : '';
          if (f.starts && f.ends && f.ends < f.starts) return setProblem(t('errors.dates'));
          if (seats !== null && !(Number.isInteger(seats) && seats >= 1))
            return setProblem(tp('errors.seats'));
          if (phone && !/^\+[1-9][0-9]{7,14}$/.test(phone)) return setProblem(t('errors.phone'));
          if (f.email.trim() && !email) return setProblem(t('errors.email'));
          if (!(Number.isInteger(grace) && grace >= 0 && grace <= 90))
            return setProblem(t('errors.grace'));
          if (monthly !== null && !(monthly >= 0)) return setProblem(t('errors.monthly'));
          setProblem(null);
          setBusy(true);
          const { error } = await supabaseBrowser().rpc('platform_contract_save', {
            p_company: c.id,
            p_starts: f.starts || (null as never),
            p_ends: f.ends || (null as never),
            p_seat_limit: seats as number,
            p_contact_name: f.name,
            p_contact_phone: phone,
            p_contact_email: email || '',
            p_monthly: monthly as number,
            p_notes: f.notes,
            p_auto_suspend: f.auto,
            p_grace: grace,
          });
          setBusy(false);
          if (error) return setProblem(tp(`errors.${platformError(error)}`));
          setSaved(true);
          onChange();
        }}
      >
        {row(
          'starts',
          t('starts'),
          <TextInput id="contract-starts" type="date" value={f.starts} onChange={set('starts')} />,
        )}
        {row(
          'ends',
          t('ends'),
          <TextInput id="contract-ends" type="date" value={f.ends} onChange={set('ends')} />,
          t('reminders'),
        )}
        {row(
          'seats',
          t('seats'),
          <TextInput
            id="contract-seats"
            type="number"
            min={1}
            inputMode="numeric"
            placeholder={tp('noLimit')}
            value={f.seats}
            onChange={set('seats')}
          />,
        )}
        {row(
          'monthly',
          t('monthly'),
          <TextInput
            id="contract-monthly"
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            value={f.monthly}
            onChange={set('monthly')}
          />,
          t('monthlyHint'),
        )}
        {row(
          'name',
          t('contactName'),
          <TextInput id="contract-name" maxLength={80} value={f.name} onChange={set('name')} />,
        )}
        {row(
          'phone',
          t('contactPhone'),
          <TextInput
            id="contract-phone"
            type="tel"
            dir="ltr"
            inputMode="tel"
            value={f.phone}
            onChange={set('phone')}
          />,
        )}
        {row(
          'email',
          t('contactEmail'),
          <TextInput
            id="contract-email"
            type="email"
            dir="ltr"
            value={f.email}
            onChange={set('email')}
          />,
        )}
        {row(
          'grace',
          t('grace'),
          <TextInput
            id="contract-grace"
            type="number"
            min={0}
            max={90}
            inputMode="numeric"
            value={f.grace}
            onChange={set('grace')}
          />,
        )}
        <div className="md:col-span-2">
          <Switch
            label={t('autoSuspend')}
            description={t('autoSuspendHint')}
            checked={f.auto}
            onChange={(v) => setF({ ...f, auto: v })}
          />
        </div>
        <div className="md:col-span-2">
          {row(
            'notes',
            t('notes'),
            <TextArea
              id="contract-notes"
              rows={3}
              maxLength={2000}
              value={f.notes}
              onChange={set('notes')}
            />,
          )}
        </div>
        {problem && (
          <p role="alert" className="text-label font-semibold text-status-blocked md:col-span-2">
            {problem}
          </p>
        )}
        {saved && (
          <p role="status" className="text-label font-semibold text-status-ready md:col-span-2">
            {tp('company.saved')}
          </p>
        )}
        <Button
          type="submit"
          size="console"
          icon={Save}
          loading={busy}
          className="md:col-span-2 md:justify-self-start"
        >
          {t('save')}
        </Button>
      </form>
    </Card>
  );
}

function VisitsTab({ c }: { c: Detail }) {
  const t = useTranslations('platform.company');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  if (c.visits.length === 0)
    return <p className="text-body text-text-secondary">{t('visitsEmpty')}</p>;
  return (
    <Card className="p-4">
      <ul className="flex flex-col divide-y divide-border">
        {c.visits.map((v, i) => (
          <li key={i} className="flex flex-wrap items-start gap-3 py-3">
            <span
              className={cn(
                'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-caption font-semibold',
                v.emergency
                  ? 'bg-badge-blocked-bg text-badge-blocked-fg'
                  : 'bg-badge-new-bg text-badge-new-fg',
              )}
            >
              {v.emergency ? <Siren aria-hidden size={16} /> : <LogIn aria-hidden size={16} />}
              {v.emergency ? t('visitEmergency') : v.until ? t('visitNormal') : t('visitLeave')}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-label font-semibold">{lt(v.summary, locale)}</span>
              {v.reason && (
                <span className="text-caption text-text-secondary">
                  {t('visitReason', { reason: v.reason })}
                </span>
              )}
              {v.actor && (
                <span className="text-caption text-text-tertiary">{lt(v.actor, locale)}</span>
              )}
            </span>
            <span className="text-caption tabular-nums text-text-secondary">
              {fmt.date(v.at)} {fmt.time(v.at)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function DataTab({ c }: { c: Detail }) {
  const t = useTranslations('platform');
  const locale = useLocale() as Locale;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>{t('company.exportTitle')}</SectionTitle>
      <p className="text-body text-text-secondary">{t('company.exportBody')}</p>
      {!c.can_read && (
        <p className="inline-flex items-start gap-2 text-label text-status-checking">
          <ShieldAlert aria-hidden size={20} className="shrink-0" />
          {t('company.exportBlocked')}
        </p>
      )}
      {msg && (
        <p
          role={msg.ok ? 'status' : 'alert'}
          className={cn(
            'text-label font-semibold',
            msg.ok ? 'text-status-ready' : 'text-status-blocked',
          )}
        >
          {msg.text}
        </p>
      )}
      <Button
        size="console"
        icon={Download}
        className="self-start"
        disabled={!c.can_read}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const { data, error } = await supabaseBrowser().rpc('platform_export_company', {
            p_company: c.id,
          });
          setBusy(false);
          if (error || !data)
            return setMsg({ ok: false, text: t(`errors.${platformError(error)}`) });
          const file = companyExportXlsx(data as never, locale, locale === 'ar' || locale === 'ur');
          download(
            exportFileName(lt(c.name, locale), riyadhDay(new Date())),
            file as BlobPart,
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          );
          setMsg({ ok: true, text: t('company.exported') });
        }}
      >
        {t('company.exportButton')}
      </Button>
    </Card>
  );
}

/** مدة الاحتفاظ بالملفات: يغيّرها مسؤول المنصة فقط، والحذف بمؤقت الخادم كل ساعة. */
function RetentionCard({ company }: { company: string }) {
  const t = useTranslations('platform.company.retention');
  const tc = useTranslations('platform');
  const fmt = useFmt();
  const ids = { selfie: useId(), voice: useId() };
  const info = useDb<{
    selfie_days: number;
    voice_days: number;
    purged_30d: number;
    last_purge: string | null;
  }>(`retention:${company}`, (db) => db.rpc('platform_retention', { p_company: company }) as never);
  const [draft, setDraft] = useState<{ selfie: string; voice: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const selfie = draft?.selfie ?? String(info.data?.selfie_days ?? RETENTION_DEFAULTS.selfieDays);
  const voice = draft?.voice ?? String(info.data?.voice_days ?? RETENTION_DEFAULTS.voiceDays);

  return (
    <Card className="flex flex-col gap-3 p-4">
      <SectionTitle>{t('title')}</SectionTitle>
      <p className="text-caption text-text-secondary">{t('hint')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field htmlFor={ids.selfie} label={t('selfieDays')}>
          <TextInput
            id={ids.selfie}
            inputMode="numeric"
            value={selfie}
            onChange={(e) => setDraft({ selfie: e.target.value, voice })}
          />
        </Field>
        <Field htmlFor={ids.voice} label={t('voiceDays')}>
          <TextInput
            id={ids.voice}
            inputMode="numeric"
            value={voice}
            onChange={(e) => setDraft({ selfie, voice: e.target.value })}
          />
        </Field>
      </div>
      <p className="text-caption text-text-secondary">
        {info.data && info.data.purged_30d > 0
          ? `${t('purged', { n: info.data.purged_30d })}${info.data.last_purge ? ` · ${fmt.date(info.data.last_purge)}` : ''}`
          : t('never')}
      </p>
      <Button
        size="console"
        variant="secondary"
        icon={Save}
        className="self-start"
        loading={busy}
        onClick={async () => {
          const s = Number(selfie);
          const v = Number(voice);
          if (!retentionValid(s) || !retentionValid(v)) {
            setMsg({ ok: false, text: t('invalid') });
            return;
          }
          setBusy(true);
          const { error } = await supabaseBrowser().rpc('platform_set_retention', {
            p_company: company,
            p_selfie_days: s,
            p_voice_days: v,
          });
          setBusy(false);
          setMsg(
            error
              ? { ok: false, text: tc(`errors.${platformError(error)}`) }
              : { ok: true, text: t('saved') },
          );
          if (!error) {
            setDraft(null);
            info.reload();
          }
        }}
      >
        {t('save')}
      </Button>
      {msg && (
        <p
          role="status"
          className={msg.ok ? 'text-label text-status-ready' : 'text-label text-status-blocked'}
        >
          {msg.text}
        </p>
      )}
    </Card>
  );
}
