'use client';

import { ArrowRight, KeyRound, LifeBuoy, Plus, Send } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { SupportMessages, SupportStatus, useSupportThread } from '@/components/support-thread';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Switch, TextArea, TextInput } from '@/components/ui/forms';
import { Card, Skeleton, StateMessage } from '@/components/ui/primitives';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

interface Request {
  id: string;
  subject: string;
  status: 'open' | 'in_progress' | 'closed';
  updated_at: string;
}

/** "طلب دعم" لمدير الشركة: يصل لصندوق صاحب المنصة، ومنه يمنح وصولاً مؤقتاً بضغطة. */
export default function ConsoleSupportPage() {
  const t = useTranslations('supportDesk');
  const fmt = useFmt();
  const { session } = useSession();
  const can = useDb<boolean>(session && !session.isDemo ? 'i-can-settings' : null, (db) =>
    db.rpc('i_can', { perm: 'settings.manage' }),
  );
  const list = useDb<Request[]>(
    can.data ? 'support-requests' : null,
    (db) =>
      db
        .from('support_requests')
        .select('id, subject, status, updated_at')
        .order('updated_at', { ascending: false }) as never,
  );
  const [active, setActive] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const thread = useSupportThread(active);
  const [granting, setGranting] = useState(false);

  if (session?.isDemo)
    return <StateMessage illustration={<Illustration name="team" />} title={t('demo')} />;
  if (can.data === false)
    return <StateMessage illustration={<Illustration name="error" />} title={t('notAllowed')} />;

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={
          <Button size="console" icon={Plus} onClick={() => setCreating(true)}>
            {t('new')}
          </Button>
        }
      />
      {!list.data ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : active && thread.data ? (
        <Card className="flex flex-col gap-4 p-4">
          <button
            type="button"
            onClick={() => setActive(null)}
            className="inline-flex min-h-touch-console w-fit items-center gap-2 text-label font-semibold text-text-secondary hover:text-text"
          >
            <ArrowRight aria-hidden size={18} className="ltr:-scale-x-100" />
            {t('back')}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="flex-1 text-h2 font-bold">{thread.data.subject}</h2>
            <SupportStatus status={thread.data.status} label={t(`status.${thread.data.status}`)} />
          </div>
          {thread.data.grant_until ? (
            <p className="inline-flex items-center gap-1.5 text-label font-semibold text-status-ready">
              <KeyRound aria-hidden size={18} />
              {t('granted', {
                date: fmt.date(thread.data.grant_until),
                time: fmt.time(thread.data.grant_until),
              })}
            </p>
          ) : (
            <Button
              size="compact"
              variant="secondary"
              icon={KeyRound}
              className="self-start"
              loading={granting}
              onClick={async () => {
                setGranting(true);
                await supabaseBrowser().rpc('support_grant', { p_request: active, p_hours: 24 });
                setGranting(false);
                thread.reload();
              }}
            >
              {t('grantNow')}
            </Button>
          )}
          <SupportMessages
            thread={thread.data}
            side="company"
            teamLabel={t('team')}
            replyLabel={t('reply')}
            sendLabel={t('replySend')}
            onSend={async (body) => {
              const { error } = await supabaseBrowser().rpc('support_reply', {
                p_request: active,
                p_body: body,
              });
              thread.reload();
              list.reload();
              return !error;
            }}
          />
        </Card>
      ) : list.data.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="team" />}
          title={t('empty')}
          body={t('emptyBody')}
          action={
            <Button size="console" icon={LifeBuoy} onClick={() => setCreating(true)}>
              {t('new')}
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {list.data.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setActive(r.id)}
                className="flex w-full flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-4 text-start hover:border-border-input"
              >
                <span className="flex flex-1 flex-col">
                  <span className="font-semibold">{r.subject}</span>
                  <span className="text-caption tabular-nums text-text-secondary">
                    {fmt.date(r.updated_at)} {fmt.time(r.updated_at)}
                  </span>
                </span>
                <SupportStatus status={r.status} label={t(`status.${r.status}`)} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <NewRequest
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            list.reload();
            setActive(id);
          }}
        />
      )}
    </>
  );
}

function NewRequest({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const t = useTranslations('supportDesk');
  const ids = { subject: useId(), body: useId() };
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [grant, setGrant] = useState(false);
  const [error, setError] = useState<'invalid' | 'tooMany' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open onClose={onClose} title={t('new')} closeLabel={t('close')}>
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (subject.trim().length < 3 || !body.trim()) return setError('invalid');
          setBusy(true);
          setError(null);
          const { data, error: e2 } = await supabaseBrowser().rpc('support_open', {
            p_subject: subject.trim(),
            p_body: body.trim(),
            p_grant_hours: grant ? 24 : (null as never),
          });
          setBusy(false);
          if (e2 || !data)
            return setError(
              e2?.code === '54000' ? 'tooMany' : e2?.code === '22023' ? 'invalid' : 'failed',
            );
          onCreated(data);
        }}
      >
        <Field htmlFor={ids.subject} label={t('subject')}>
          <TextInput
            id={ids.subject}
            maxLength={120}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
        </Field>
        <Field htmlFor={ids.body} label={t('body')}>
          <TextArea
            id={ids.body}
            rows={5}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
          />
        </Field>
        <Switch
          label={t('grant')}
          description={t('grantHint')}
          icon={KeyRound}
          checked={grant}
          onChange={setGrant}
        />
        {error && (
          <p role="alert" className={cn('text-label font-semibold text-status-blocked')}>
            {t(`errors.${error}`)}
          </p>
        )}
        <Button type="submit" size="console" icon={Send} loading={busy}>
          {t('send')}
        </Button>
      </form>
    </Dialog>
  );
}
