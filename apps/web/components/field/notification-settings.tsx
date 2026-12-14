'use client';

import {
  FileBarChart,
  Megaphone,
  AtSign,
  Bell,
  BellOff,
  CalendarClock,
  ClipboardList,
  MapPinCheck,
  Moon,
  PackageSearch,
  Siren,
  Smartphone,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Switch, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, SectionTitle } from '@/components/ui/primitives';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push/client';
import { supabaseBrowser } from '@/lib/supabase/client';

type Notify = {
  direct: boolean;
  mentions: boolean;
  tasks: boolean;
  groups: boolean;
  escalation: boolean;
  precheck: boolean;
  schedule: boolean;
  attendance: boolean;
  announcements: boolean;
  reports: boolean;
  quiet_from: string | null;
  quiet_to: string | null;
};
const DEFAULTS: Notify = {
  direct: true,
  mentions: true,
  tasks: true,
  groups: false,
  escalation: true,
  precheck: true,
  schedule: true,
  attendance: true,
  announcements: true,
  reports: true,
  quiet_from: null,
  quiet_to: null,
};
const CATEGORIES: Array<[keyof Omit<Notify, 'quiet_from' | 'quiet_to'>, LucideIcon]> = [
  ['direct', Smartphone],
  ['mentions', AtSign],
  ['tasks', ClipboardList],
  ['groups', Users],
  ['escalation', Siren],
  ['precheck', PackageSearch],
  ['schedule', CalendarClock],
  ['attendance', MapPinCheck],
  ['announcements', Megaphone],
  ['reports', FileBarChart],
];

/** إشعارات الجوال وتفضيلاتها: تفعيل الجهاز، الفئات، ساعات الهدوء. العاجل يتجاوز الهدوء */
export function NotificationSettings() {
  const t = useTranslations('account.notify');
  const { session } = useSession();
  const me = session?.profile.id ?? null;
  const [state, setState] = useState<PushState | null>(null);
  const [notify, setNotify] = useState<Notify>(DEFAULTS);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void pushState().then((s) => !cancelled && setState(s));
    if (me) {
      void supabaseBrowser()
        .from('user_preferences')
        .select('notify')
        .eq('user_id', me)
        .maybeSingle()
        .then(({ data }) => {
          if (!cancelled && data?.notify)
            setNotify({ ...DEFAULTS, ...(data.notify as Partial<Notify>) });
        });
    }
    return () => {
      cancelled = true;
    };
  }, [me]);

  const save = (patch: Partial<Notify>) => {
    const next = { ...notify, ...patch };
    setNotify(next);
    if (me)
      void supabaseBrowser()
        .from('user_preferences')
        .upsert({ user_id: me, notify: next, updated_at: new Date().toISOString() })
        .then(() => undefined);
  };

  async function toggleDevice() {
    if (!me) return;
    setBusy(true);
    const next = state === 'on' ? await disablePush() : await enablePush(me);
    // الموافقة تُسجَّل في الحساب (كما في بقية الموافقات)
    if (next === 'on' || (state === 'on' && next === 'off')) {
      void supabaseBrowser()
        .from('consents')
        .insert({ user_id: me, kind: 'notifications', granted: next === 'on' })
        .then(() => undefined);
    }
    setState(next);
    setBusy(false);
  }

  const quiet = Boolean(notify.quiet_from && notify.quiet_to);

  return (
    <section aria-labelledby="notify" className="flex flex-col gap-3">
      <SectionTitle id="notify">{t('title')}</SectionTitle>
      <Card className="flex flex-col gap-3 p-4">
        <div className="flex items-center gap-3">
          {state === 'on' ? (
            <Bell aria-hidden size={24} className="text-status-ready" />
          ) : (
            <BellOff aria-hidden size={24} className="text-text-tertiary" />
          )}
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-body font-semibold">{t('device')}</span>
            <span className="text-caption text-text-secondary">
              {state ? t(`state.${state}`) : '…'}
            </span>
          </div>
          {(state === 'on' || state === 'off') && (
            <Button
              size="field"
              variant={state === 'on' ? 'secondary' : 'primary'}
              loading={busy}
              onClick={toggleDevice}
            >
              {state === 'on' ? t('disable') : t('enable')}
            </Button>
          )}
        </div>
        {state === 'denied' && (
          <InlineAlert tone="warning" icon={BellOff} title={t('deniedHelp')} />
        )}
      </Card>

      <Card className="divide-y divide-border px-4">
        {CATEGORIES.map(([key, Icon]) => (
          <Switch
            key={key}
            icon={Icon}
            checked={notify[key]}
            onChange={(v) => save({ [key]: v })}
            label={t(`category.${key}`)}
            description={t(`categoryHint.${key}`)}
          />
        ))}
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <Switch
          icon={Moon}
          checked={quiet}
          onChange={(v) =>
            save(
              v ? { quiet_from: '22:00', quiet_to: '06:00' } : { quiet_from: null, quiet_to: null },
            )
          }
          label={t('quiet')}
          description={t('quietHint')}
        />
        {quiet && (
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-label font-semibold">
              {t('from')}
              <TextInput
                type="time"
                lang="en"
                value={notify.quiet_from ?? ''}
                onChange={(e) => save({ quiet_from: e.target.value })}
              />
            </label>
            <label className="flex flex-col gap-1 text-label font-semibold">
              {t('to')}
              <TextInput
                type="time"
                lang="en"
                value={notify.quiet_to ?? ''}
                onChange={(e) => save({ quiet_to: e.target.value })}
              />
            </label>
          </div>
        )}
      </Card>
    </section>
  );
}
