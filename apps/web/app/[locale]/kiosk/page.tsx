'use client';

import type { StatusEvent } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import {
  ArrowRight,
  Check,
  ClipboardList,
  Delete,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Power,
  TriangleAlert,
  WifiOff,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { StatusPanel } from '@/components/field/status-panel';
import { Illustration } from '@/components/illustrations';
import { LanguageSwitcher } from '@/components/language-switcher';
import { LogoMark } from '@/components/logo';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/forms';
import { Card, InlineAlert, Skeleton, StateMessage } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { clockText } from '@/lib/field';
import { useFmt } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import {
  KIOSK_TOKEN_KEY,
  kioskCall,
  type KioskAction,
  type KioskOpen,
  type KioskPerson,
  type KioskRoster,
} from '@/lib/kiosk';

const IDLE_MS = 60_000;
const noSubscribe = () => () => {};
/** رمز الجهاز من التخزين المحلي (null = غير مفعّل، أو التخزين مقفل) */
const readToken = () => {
  try {
    return localStorage.getItem(KIOSK_TOKEN_KEY);
  } catch {
    return null;
  }
};

type Screen =
  | { kind: 'names' }
  | { kind: 'pin'; user: string; name: LocalizedText }
  | { kind: 'person'; session: string; person: KioskPerson };

/**
 * الجهاز المشترك: تابلت ثابت في الموقع. الموظف يختار اسمه ويدخل رمزه،
 * ثم يسجل الحضور والانصراف وحالته ويرى مهامه للقراءة فقط. لا حساب مفتوح في الجهاز.
 */
export default function KioskPage() {
  const t = useTranslations('field.kiosk');
  const te = useTranslations('run.errors');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [roster, setRoster] = useState<KioskRoster | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen>({ kind: 'names' });
  const [notice, setNotice] = useState<string | null>(null);
  const [leave, setLeave] = useState(false);

  const token = useSyncExternalStore(noSubscribe, readToken, () => undefined);
  const [tick, setTick] = useState(0);

  // قائمة الأسماء: الآن وكل دقيقة وبعد كل خروج
  useEffect(() => {
    if (!token) return;
    let off = false;
    const run = async () => {
      const res = await kioskCall<KioskRoster>({ op: 'roster', token });
      if (off) return;
      if (res.error) setError(res.error);
      else {
        setError(null);
        setRoster(res.data);
      }
    };
    void run();
    const id = setInterval(() => void run(), 60_000);
    return () => {
      off = true;
      clearInterval(id);
    };
  }, [token, tick]);

  const home = useCallback(
    async (session?: string) => {
      if (session && token) await kioskCall({ op: 'close', token, session });
      setScreen({ kind: 'names' });
      setTick((x) => x + 1);
    },
    [token],
  );

  // يرجع لقائمة الأسماء بعد دقيقة بلا لمس
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (screen.kind === 'names') return;
    const reset = () => {
      if (idle.current) clearTimeout(idle.current);
      idle.current = setTimeout(
        () => void home(screen.kind === 'person' ? screen.session : undefined),
        IDLE_MS,
      );
    };
    reset();
    window.addEventListener('pointerdown', reset);
    window.addEventListener('keydown', reset);
    return () => {
      if (idle.current) clearTimeout(idle.current);
      window.removeEventListener('pointerdown', reset);
      window.removeEventListener('keydown', reset);
    };
  }, [screen, home]);

  const header = (
    <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3">
      <div className="flex items-center gap-3">
        <LogoMark />
        <div className="flex flex-col">
          <span className="text-label font-bold">
            {roster ? lt(roster.site, locale) : t('title')}
          </span>
          {roster && <span className="text-caption text-text-secondary">{roster.kiosk.name}</span>}
        </div>
      </div>
      <LanguageSwitcher />
    </header>
  );

  let body: React.ReactNode;
  if (token === undefined) body = <Skeleton className="m-4 h-96 rounded-xl" />;
  else if (!token || error === 'kiosk_invalid')
    body = (
      <StateMessage
        illustration={<Illustration name="error" />}
        title={t('invalid')}
        body={t('invalidHint')}
        action={
          <Link href="/login" className="text-label font-bold text-primary underline">
            <LogIn aria-hidden size={16} className="me-1 inline" />
            {t('leave')}
          </Link>
        }
      />
    );
  else if (error === 'offline' && !roster)
    body = <StateMessage illustration={<Illustration name="offline" />} title={t('offline')} />;
  else if (!roster) body = <Skeleton className="m-4 h-96 rounded-xl" />;
  else if (!roster.modules.shifts && !roster.modules.attendance)
    body = <StateMessage illustration={<Illustration name="error" />} title={t('off')} />;
  else if (screen.kind === 'names')
    body = (
      <Names
        roster={roster}
        notice={notice}
        onPick={(p) => {
          setNotice(null);
          setScreen({ kind: 'pin', user: p.user, name: p.name });
        }}
      />
    );
  else if (screen.kind === 'pin')
    body = (
      <PinPad
        token={token}
        name={screen.name}
        user={screen.user}
        demo={roster.company.is_demo}
        onBack={() => setScreen({ kind: 'names' })}
        onOpen={(session, person) => setScreen({ kind: 'person', session, person })}
      />
    );
  else
    body = (
      <PersonScreen
        token={token}
        session={screen.session}
        person={screen.person}
        attendanceOn={roster.modules.attendance}
        shiftsOn={roster.modules.shifts}
        onPerson={(person) => setScreen({ ...screen, person })}
        onExpired={() => {
          setNotice(t('expired'));
          setScreen({ kind: 'names' });
        }}
        onDone={() => void home(screen.session)}
      />
    );

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {header}
      {error === 'offline' && roster && (
        <p
          role="status"
          className="flex items-center gap-2 bg-status-checking-subtle px-4 py-2 text-label font-semibold text-status-checking"
        >
          <WifiOff aria-hidden size={18} /> {t('offline')}
        </p>
      )}
      {error && error !== 'offline' && error !== 'kiosk_invalid' && (
        <div className="px-4 pt-3">
          <InlineAlert tone="danger" icon={TriangleAlert} title={te(error as never)} />
        </div>
      )}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 p-4">{body}</main>
      {token && (
        <footer className="flex justify-center p-4">
          <Button variant="ghost" size="compact" icon={Power} onClick={() => setLeave(true)}>
            {t('leave')}
          </Button>
        </footer>
      )}
      <Dialog
        open={leave}
        onClose={() => setLeave(false)}
        title={t('leave')}
        closeLabel={t('back')}
        footer={
          <Button
            fullWidth
            variant="danger"
            icon={Power}
            onClick={() => {
              localStorage.removeItem(KIOSK_TOKEN_KEY);
              router.replace('/login');
            }}
          >
            {t('leave')}
          </Button>
        }
      >
        <p className="p-4 text-body">{t('leaveConfirm')}</p>
      </Dialog>
    </div>
  );
}

function Names({
  roster,
  notice,
  onPick,
}: {
  roster: KioskRoster;
  notice: string | null;
  onPick: (p: KioskRoster['people'][number]) => void;
}) {
  const t = useTranslations('field.kiosk');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [q, setQ] = useState('');
  const locked = roster.kiosk.locked_until && new Date(roster.kiosk.locked_until) > new Date();
  const shown = roster.people.filter((p) => !q.trim() || lt(p.name, locale).includes(q.trim()));
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h1 font-bold">{t('pickName')}</h1>
      {notice && <InlineAlert tone="info" icon={Lock} title={notice} />}
      {locked && (
        <InlineAlert
          tone="danger"
          icon={Lock}
          title={t('kioskLocked', { time: fmt.time(roster.kiosk.locked_until!) })}
        />
      )}
      <SearchInput
        label={t('search')}
        placeholder={t('search')}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((p) => (
          <li key={p.user}>
            <button
              type="button"
              disabled={Boolean(locked)}
              onClick={() => {
                haptic('tap');
                onPick(p);
              }}
              className="flex min-h-touch-primary w-full flex-col items-start gap-1 rounded-xl border border-border bg-surface p-4 text-start shadow-sm disabled:opacity-50"
            >
              <span className="text-h2 font-bold">{lt(p.name, locale)}</span>
              {!p.has_pin && (
                <span className="flex items-center gap-1 text-caption text-text-secondary">
                  <KeyRound aria-hidden size={14} /> {t('noPin')}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PinPad({
  token,
  user,
  name,
  demo,
  onBack,
  onOpen,
}: {
  token: string;
  user: string;
  name: LocalizedText;
  demo: boolean;
  onBack: () => void;
  onOpen: (session: string, person: KioskPerson) => void;
}) {
  const t = useTranslations('field.kiosk');
  const te = useTranslations('run.errors');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'danger' | 'info'; text: string } | null>(null);

  const submit = async (value: string) => {
    setBusy(true);
    const res = await kioskCall<KioskOpen>({ op: 'open', token, user, pin: value });
    setBusy(false);
    setPin('');
    if (res.error || !res.data) {
      haptic('error');
      return setMsg({
        tone: 'danger',
        text: res.error === 'offline' ? t('offline') : te('failed'),
      });
    }
    const d = res.data;
    if (d.ok) {
      haptic('success');
      return onOpen(d.session, d.person);
    }
    haptic('error');
    if (d.reason === 'wrong_pin') setMsg({ tone: 'danger', text: t('wrong', { left: d.left }) });
    else if (d.reason === 'locked')
      setMsg({ tone: 'danger', text: t('locked', { time: fmt.time(d.until) }) });
    else if (d.reason === 'kiosk_locked')
      setMsg({ tone: 'danger', text: t('kioskLocked', { time: fmt.time(d.until) }) });
    else if (d.reason === 'no_pin')
      setMsg({ tone: 'info', text: `${t('noPin')}. ${t('noPinHint')}` });
    else setMsg({ tone: 'danger', text: te('failed') });
  };

  const press = (d: string) => {
    if (busy || pin.length >= 4) return;
    haptic('tap');
    const next = pin + d;
    setPin(next);
    if (next.length === 4) void submit(next);
  };

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-4">
      <Button
        variant="ghost"
        size="compact"
        icon={ArrowRight}
        onClick={onBack}
        className="self-start"
      >
        {t('back')}
      </Button>
      <h1 className="text-h1 font-bold">{t('pinFor', { name: lt(name, locale) })}</h1>
      {demo && <p className="text-label font-semibold text-primary">{t('demoPin')}</p>}
      <div
        className="flex justify-center gap-4"
        aria-label={t('enterPin')}
        role="status"
        aria-live="polite"
      >
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            aria-hidden
            className={cn(
              'size-5 rounded-full border-2 border-primary',
              i < pin.length && 'bg-primary',
            )}
          />
        ))}
        <span className="sr-only">{pin.length}/4</span>
      </div>
      {msg && (
        <InlineAlert
          tone={msg.tone}
          icon={msg.tone === 'danger' ? TriangleAlert : KeyRound}
          title={msg.text}
        />
      )}
      <div className="grid grid-cols-3 gap-3" dir="ltr">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <PadKey key={d} label={t('digit', { d })} onClick={() => press(d)} disabled={busy}>
            {d}
          </PadKey>
        ))}
        <span />
        <PadKey label={t('digit', { d: '0' })} onClick={() => press('0')} disabled={busy}>
          0
        </PadKey>
        <PadKey
          label={t('del')}
          onClick={() => setPin((p) => p.slice(0, -1))}
          disabled={busy || pin.length === 0}
        >
          <Delete aria-hidden size={28} />
        </PadKey>
      </div>
    </div>
  );
}

function PadKey({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid min-h-20 place-items-center rounded-xl border border-border bg-surface text-display font-bold tabular-nums shadow-sm active:bg-primary-subtle disabled:opacity-50"
      lang="en"
    >
      {children}
    </button>
  );
}

function PersonScreen({
  token,
  session,
  person,
  attendanceOn,
  shiftsOn,
  onPerson,
  onExpired,
  onDone,
}: {
  token: string;
  session: string;
  person: KioskPerson;
  attendanceOn: boolean;
  shiftsOn: boolean;
  onPerson: (p: KioskPerson) => void;
  onExpired: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('field.kiosk');
  const te = useTranslations('run.errors');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [busy, setBusy] = useState<KioskAction | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const act = async (action: KioskAction) => {
    setErr(null);
    const res = await kioskCall<{ ok: true; person: KioskPerson }>({
      op: 'act',
      token,
      session,
      action,
    });
    if (res.error === 'kiosk_session_expired') {
      onExpired();
      return false;
    }
    if (res.error || !res.data) {
      setErr(res.error ?? 'failed');
      return false;
    }
    onPerson(res.data.person);
    return true;
  };

  const attendanceBtn = async (action: 'check_in' | 'check_out') => {
    setBusy(action);
    haptic('tap');
    const ok = await act(action);
    setBusy(null);
    haptic(ok ? 'success' : 'error');
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h1 font-bold">{t('hello', { name: lt(person.name, locale) })}</h1>
        <Button size="primary" icon={Check} onClick={onDone}>
          {t('done')}
        </Button>
      </div>
      <p className="text-caption text-text-secondary">{t('doneHint')}</p>
      {err && (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={err === 'offline' ? t('offline') : te(err as never)}
        />
      )}
      {person.points.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-h2 font-bold">
          <MapPin aria-hidden size={22} className="text-primary" />
          {t('pointToday', { point: lt(p.name, locale) })}
          {p.shift && (
            <span className="text-label font-normal text-text-secondary">
              {clockText(fmt.time, p.shift.starts)} – {clockText(fmt.time, p.shift.ends)}
            </span>
          )}
        </p>
      ))}
      {attendanceOn && (person.can_check_in || person.can_check_out) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {person.can_check_in && (
            <Button
              size="primary"
              icon={LogIn}
              fullWidth
              loading={busy === 'check_in'}
              onClick={() => attendanceBtn('check_in')}
            >
              {t('checkIn')}
            </Button>
          )}
          {person.can_check_out && (
            <Button
              size="primary"
              variant="secondary"
              icon={LogOut}
              fullWidth
              loading={busy === 'check_out'}
              onClick={() => attendanceBtn('check_out')}
            >
              {t('checkOut')}
            </Button>
          )}
        </div>
      )}
      {shiftsOn && (
        <Card className="p-4">
          <StatusPanel
            big
            state={person.state}
            since={person.since}
            checkedIn={person.checked_in}
            attendanceOn={attendanceOn}
            breakMinutes={person.break_minutes}
            breakEnabled={person.break_enabled}
            showCheckInLink={false}
            onSet={(e: StatusEvent) => act(e)}
          />
        </Card>
      )}
      <Card className="flex flex-col gap-2 p-4">
        <h2 className="flex items-center gap-2 text-label font-bold">
          <ClipboardList aria-hidden size={18} /> {t('tasks')}
        </h2>
        {person.tasks.length === 0 ? (
          <p className="text-body text-text-secondary">{t('noTasks')}</p>
        ) : (
          <ul className="divide-y divide-border">
            {person.tasks.map((x) => (
              <li key={x.code} className="flex items-center justify-between gap-2 py-2 text-body">
                <span>{typeof x.title === 'string' ? x.title : lt(x.title, locale)}</span>
                <span className="text-caption text-text-secondary">{fmt.time(x.due_at)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-caption text-text-secondary">{t('tasksHint')}</p>
      </Card>
    </div>
  );
}
