'use client';

import type { Locale } from '@tick/i18n';
import { Ban, CheckCheck, CircleCheck, Clock, Info, Megaphone, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useMemo, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, TextArea, TextInput } from '@/components/ui/forms';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { platformError } from '@/lib/platform';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

interface Announcement {
  id: string;
  body: LocalizedText;
  tone: 'info' | 'warning';
  starts_at: string;
  ends_at: string;
  cancelled_at: string | null;
}

/** "2026-11-19T23:00" بالتوقيت المحلي للمتصفح لحقل datetime-local */
function localInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** إعلان لمديري الشركات: شريط في لوحاتهم بين وقتين. */
export default function PlatformAnnouncementsPage() {
  const t = useTranslations('platform.announce');
  const tp = useTranslations('platform');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const ids = { body: useId(), starts: useId(), ends: useId() };
  const now = useMemo(() => new Date(), []);
  const [body, setBody] = useState('');
  const [tone, setTone] = useState<'info' | 'warning'>('info');
  const [starts, setStarts] = useState(() => localInput(now));
  const [ends, setEnds] = useState(() => localInput(new Date(now.getTime() + 86_400_000)));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useDb<Announcement[]>(
    'platform-announcements',
    (db) =>
      db
        .from('platform_announcements')
        .select('id, body, tone, starts_at, ends_at, cancelled_at')
        .order('created_at', { ascending: false })
        .limit(50) as never,
  );

  const state = (a: Announcement) =>
    a.cancelled_at
      ? 'cancelled'
      : new Date(a.ends_at) <= now
        ? 'ended'
        : new Date(a.starts_at) > now
          ? 'scheduled'
          : 'live';

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <Card className="p-4">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const text = body.trim();
            if (text.length < 3 || text.length > 300)
              return setMsg({ ok: false, text: t('errors.body') });
            const s = new Date(starts);
            const en = new Date(ends);
            if (!(en > s) || en.getTime() > Date.now() + 60 * 86_400_000)
              return setMsg({ ok: false, text: t('errors.dates') });
            setBusy(true);
            const { error } = await supabaseBrowser().rpc('platform_announcement_save', {
              p_body: text,
              p_tone: tone,
              p_starts: s.toISOString(),
              p_ends: en.toISOString(),
            });
            setBusy(false);
            if (error)
              return setMsg({
                ok: false,
                text:
                  error.code === '22023' ? t('errors.dates') : tp(`errors.${platformError(error)}`),
              });
            setMsg({ ok: true, text: t('published') });
            setBody('');
            list.reload();
          }}
        >
          <Field htmlFor={ids.body} label={t('body')} hint={t('bodyHint')}>
            <TextArea
              id={ids.body}
              rows={3}
              maxLength={300}
              value={body}
              aria-describedby={`${ids.body}-hint`}
              onChange={(e) => setBody(e.target.value)}
              required
            />
          </Field>
          <ChipGroup
            label={t('tone')}
            value={[tone]}
            onChange={(v) => setTone((v[0] as 'info' | 'warning') ?? 'info')}
            options={[
              { value: 'info', label: t('tones.info'), icon: Info },
              { value: 'warning', label: t('tones.warning'), icon: TriangleAlert },
            ]}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Field htmlFor={ids.starts} label={t('starts')}>
              <TextInput
                id={ids.starts}
                type="datetime-local"
                value={starts}
                onChange={(e) => setStarts(e.target.value)}
              />
            </Field>
            <Field htmlFor={ids.ends} label={t('ends')}>
              <TextInput
                id={ids.ends}
                type="datetime-local"
                value={ends}
                onChange={(e) => setEnds(e.target.value)}
              />
            </Field>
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
          <Button
            type="submit"
            size="console"
            icon={Megaphone}
            loading={busy}
            className="self-start"
          >
            {t('publish')}
          </Button>
        </form>
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <SectionTitle>{t('list')}</SectionTitle>
        {!list.data ? (
          <Skeleton className="h-24" />
        ) : list.data.length === 0 ? (
          <p className="text-body text-text-secondary">{t('empty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {list.data.map((a) => {
              const s = state(a);
              const Icon = a.tone === 'warning' ? TriangleAlert : Info;
              const StateIcon = {
                live: CircleCheck,
                scheduled: Clock,
                ended: CheckCheck,
                cancelled: Ban,
              }[s];
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                  <Icon
                    aria-hidden
                    size={22}
                    className={
                      a.tone === 'warning' ? 'text-status-checking' : 'text-status-in-progress'
                    }
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold">{lt(a.body, locale)}</span>
                    <span className="text-caption tabular-nums text-text-secondary">
                      {t('range', {
                        from: `${fmt.date(a.starts_at)} ${fmt.time(a.starts_at)}`,
                        to: `${fmt.date(a.ends_at)} ${fmt.time(a.ends_at)}`,
                      })}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-caption font-semibold',
                      s === 'live'
                        ? 'bg-badge-ready-bg text-badge-ready-fg'
                        : s === 'scheduled'
                          ? 'bg-badge-new-bg text-badge-new-fg'
                          : 'bg-badge-cancelled-bg text-badge-cancelled-fg',
                    )}
                  >
                    <StateIcon aria-hidden size={16} />
                    {t(`state.${s}`)}
                  </span>
                  {(s === 'live' || s === 'scheduled') && (
                    <Button
                      size="compact"
                      variant="ghost"
                      icon={Ban}
                      onClick={async () => {
                        await supabaseBrowser().rpc('platform_announcement_cancel', { p_id: a.id });
                        list.reload();
                      }}
                    >
                      {t('cancel')}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
