'use client';

import { announcementValid, canRemind, readStats } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  Archive,
  BellRing,
  CircleCheck,
  Clock,
  Megaphone,
  Send,
  Siren,
  TriangleAlert,
  Users,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Switch, TextArea, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { Link } from '@/i18n/navigation';
import { useChatDirectory } from '@/lib/chat';
import { cn } from '@/lib/cn';
import {
  commsRpc,
  useAnnouncementsAdmin,
  useAnnouncementsFeed,
  type AdminItem,
  type CommsError,
  type FeedItem,
  type StatusRow,
} from '@/lib/comms';
import { useFmt, useNow } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useDb } from '@/lib/use-db';

/** شريط أعلى "مهامي": إعلانات لم تُقرأ (لون + أيقونة + نص) */
export function AnnouncementBanner() {
  const t = useTranslations('comms.ann');
  const feed = useAnnouncementsFeed();
  const unread = (feed.data ?? []).filter((a) => !a.read_at);
  if (unread.length === 0) return null;
  const urgent = unread.some((a) => a.urgent);
  return (
    <Link
      href="/m/announcements"
      className={cn(
        'flex min-h-touch-min items-center gap-3 rounded-xl px-4 py-3 text-label font-bold',
        urgent
          ? 'bg-status-blocked-subtle text-status-blocked ring-1 ring-status-blocked'
          : 'bg-status-in-progress-subtle text-status-in-progress',
      )}
    >
      {urgent ? <Siren aria-hidden size={22} /> : <Megaphone aria-hidden size={22} />}
      <span className="flex-1">{t('banner', { n: unread.length })}</span>
    </Link>
  );
}

/** إعلان واحد للموظف مع زر "قرأت" */
export function AnnouncementCard({ a, onRead }: { a: FeedItem; onRead: () => void }) {
  const t = useTranslations('comms.ann');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const dir = useChatDirectory();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const author = a.author_id ? dir.people.get(a.author_id) : null;

  async function read() {
    setBusy(true);
    setError(false);
    const res = await commsRpc('announcement_ack', { p_id: a.id });
    setBusy(false);
    if (res.error) return setError(true);
    haptic('success');
    onRead();
  }

  return (
    <Card
      as="article"
      className={cn('flex flex-col gap-3 p-4', !a.read_at && a.urgent && 'border-status-blocked')}
    >
      <div className="flex flex-wrap items-center gap-2">
        {a.urgent && (
          <span className="inline-flex items-center gap-1 rounded-full bg-status-blocked-subtle px-2.5 py-0.5 text-caption font-bold text-status-blocked">
            <Siren aria-hidden size={14} />
            {t('urgent')}
          </span>
        )}
        {!a.read_at && (
          <span className="inline-flex items-center gap-1 rounded-full bg-status-in-progress-subtle px-2.5 py-0.5 text-caption font-bold text-status-in-progress">
            <Clock aria-hidden size={14} />
            {t('unread')}
          </span>
        )}
        <span className="text-caption text-text-secondary">
          {author && `${t('from', { name: lt(author.name as LocalizedText, locale) })} · `}
          {fmt.date(a.created_at)} {fmt.time(a.created_at)}
        </span>
      </div>
      <h2 className="text-card-title font-bold">{a.title}</h2>
      <p className="whitespace-pre-wrap text-body">{a.body}</p>
      {a.read_at ? (
        <p className="inline-flex items-center gap-2 text-label font-semibold text-status-ready">
          <CircleCheck aria-hidden size={20} />
          {t('readAt', { time: `${fmt.date(a.read_at)} ${fmt.time(a.read_at)}` })}
        </p>
      ) : (
        <Button size="field" icon={CircleCheck} loading={busy} onClick={() => void read()}>
          {t('read')}
        </Button>
      )}
      {error && <InlineAlert tone="danger" icon={TriangleAlert} title={t('failed')} />}
    </Card>
  );
}

/** نشر إعلان: الناشر يختار كل الشركة (المالك) أو موقعه */
export function AnnouncementComposer({ onPosted }: { onPosted: () => void }) {
  const t = useTranslations('commsAdmin.ann');
  const locale = useLocale() as Locale;
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const owner = session?.claims.app_role === 'owner';
  const mySite = session?.memberships.find((m) => m.company_id === co)?.site_id ?? null;
  const sites = useDb<Array<Pick<Tables<'sites'>, 'id' | 'name'>>>(co && `ann-sites:${co}`, (db) =>
    db.from('sites').select('id, name').eq('company_id', co!).order('created_at'),
  );
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [site, setSite] = useState<string>(owner ? '' : (mySite ?? ''));
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CommsError | 'invalid' | null>(null);
  const [done, setDone] = useState(false);

  async function post() {
    if (!announcementValid(title, body)) return setError('invalid');
    setBusy(true);
    setError(null);
    const res = await commsRpc('announcement_post', {
      p_title: title.trim(),
      p_body: body.trim(),
      p_site: site || null,
      p_urgent: urgent,
    });
    setBusy(false);
    if (res.error) return setError(res.error);
    haptic('success');
    setTitle('');
    setBody('');
    setUrgent(false);
    setDone(true);
    onPosted();
  }

  const options = (sites.data ?? []).filter((s) => owner || s.id === mySite);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void post();
      }}
    >
      <Field label={t('fieldTitle')} htmlFor="ann-title">
        <TextInput
          id="ann-title"
          value={title}
          maxLength={120}
          onChange={(e) => {
            setTitle(e.target.value);
            setDone(false);
          }}
        />
      </Field>
      <Field label={t('fieldBody')} htmlFor="ann-body">
        <TextArea
          id="ann-body"
          rows={4}
          value={body}
          maxLength={2000}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <Field label={t('fieldSite')} htmlFor="ann-site">
        <select
          id="ann-site"
          value={site}
          onChange={(e) => setSite(e.target.value)}
          className="min-h-touch-min rounded-lg border border-border-input bg-surface px-3 text-body"
        >
          {owner && <option value="">{t('wholeCompany')}</option>}
          {options.map((s) => (
            <option key={s.id} value={s.id}>
              {lt(s.name as LocalizedText, locale)}
            </option>
          ))}
        </select>
      </Field>
      <Switch checked={urgent} onChange={setUrgent} icon={Siren} label={t('fieldUrgent')} />
      {error && (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={
            error === 'invalid' || error === 'invalid_announcement'
              ? t('invalid')
              : error === 'not_allowed'
                ? t('noPermission')
                : t('failed')
          }
        />
      )}
      {done && <InlineAlert tone="success" icon={CircleCheck} title={t('posted')} />}
      <Button type="submit" size="field" icon={Send} loading={busy}>
        {t('post')}
      </Button>
    </form>
  );
}

/** "قرأ س من ص" بشريط تقدم ونص */
function ReadBar({ audience, reads }: { audience: number; reads: number }) {
  const t = useTranslations('commsAdmin.ann');
  const s = readStats(audience, reads);
  const all = s.total > 0 && s.unread === 0;
  return (
    <div className="flex flex-col gap-1.5">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 text-label font-semibold',
          all ? 'text-status-ready' : 'text-text',
        )}
      >
        {all ? <CircleCheck aria-hidden size={18} /> : <Users aria-hidden size={18} />}
        {all ? t('allRead') : t('readOf', { read: s.read, total: s.total })}
      </span>
      <span
        role="meter"
        aria-valuemin={0}
        aria-valuemax={s.total}
        aria-valuenow={s.read}
        aria-label={t('readOf', { read: s.read, total: s.total })}
        className="h-2 w-full overflow-hidden rounded-full bg-bg"
      >
        <span
          className={cn('block h-full rounded-full', all ? 'bg-status-ready' : 'bg-primary')}
          style={{ width: `${s.pct ?? 0}%` }}
        />
      </span>
    </div>
  );
}

/** قائمة الناشر: الإعلانات بقراءاتها، ومن قرأ ومن لا، والتذكير والأرشفة */
export function AnnouncementAdminList({ size = 'field' }: { size?: 'field' | 'console' }) {
  const t = useTranslations('commsAdmin.ann');
  const tw = useTranslations('comms.ann');
  const tc = useTranslations('common');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const [archived, setArchived] = useState(false);
  const list = useAnnouncementsAdmin(archived);
  const [open, setOpen] = useState<AdminItem | null>(null);
  const [rows, setRows] = useState<StatusRow[] | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  async function details(a: AdminItem) {
    setOpen(a);
    setRows(null);
    setMsg(null);
    const res = await commsRpc<StatusRow[]>('announcement_status', { p_id: a.id });
    setRows(res.data ?? []);
  }
  async function remind(a: AdminItem) {
    const res = await commsRpc<number>('announcement_remind', { p_id: a.id });
    setMsg(
      res.error
        ? {
            tone: 'danger',
            text: res.error === 'remind_too_soon' ? t('remindTooSoon') : t('failed'),
          }
        : { tone: 'success', text: t('reminded', { n: res.data ?? 0 }) },
    );
    list.reload();
  }
  async function archive(a: AdminItem) {
    const res = await commsRpc('announcement_archive', { p_id: a.id });
    if (res.error) return setMsg({ tone: 'danger', text: t('failed') });
    setOpen(null);
    list.reload();
  }

  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" aria-label={t('manage')} className="flex gap-2">
        {([false, true] as const).map((v) => (
          <button
            key={String(v)}
            type="button"
            role="tab"
            aria-selected={archived === v}
            onClick={() => setArchived(v)}
            className={cn(
              'min-h-touch-console rounded-full border px-4 text-label font-semibold',
              archived === v
                ? 'border-primary bg-primary text-on-primary'
                : 'border-border bg-surface',
            )}
          >
            {v ? t('archived') : t('active')}
          </button>
        ))}
      </div>
      {msg && !open && (
        <InlineAlert
          tone={msg.tone}
          icon={msg.tone === 'success' ? CircleCheck : TriangleAlert}
          title={msg.text}
        />
      )}
      {!list.data ? (
        <Skeleton className="h-32 rounded-xl" />
      ) : list.data.length === 0 ? (
        <p className="text-label text-text-secondary">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.data.map((a) => (
            <Card as="li" key={a.id} className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                {a.urgent && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-status-blocked-subtle px-2.5 py-0.5 text-caption font-bold text-status-blocked">
                    <Siren aria-hidden size={14} />
                    {tw('urgent')}
                  </span>
                )}
                <span className="text-caption text-text-secondary">
                  {t('postedAt', { time: `${fmt.date(a.created_at)} ${fmt.time(a.created_at)}` })}
                </span>
              </div>
              <h3 className="text-card-title font-bold">{a.title}</h3>
              <p className="line-clamp-3 whitespace-pre-wrap text-body text-text-secondary">
                {a.body}
              </p>
              <ReadBar audience={a.audience} reads={a.reads} />
              <div className="flex flex-wrap gap-2">
                <Button
                  size={size}
                  variant="secondary"
                  icon={Users}
                  onClick={() => void details(a)}
                >
                  {t('details')}
                </Button>
                {!a.archived_at && a.reads < a.audience && (
                  <Button
                    size={size}
                    variant="tertiary"
                    icon={BellRing}
                    disabled={!canRemind(a.last_reminded_at, now)}
                    disabledReason={t('remindTooSoon')}
                    onClick={() => void remind(a)}
                  >
                    {t('remind')}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </ul>
      )}

      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        variant="sheet"
        title={open?.title ?? ''}
        closeLabel={tc('close')}
      >
        {open && (
          <div className="flex flex-col gap-4">
            <ReadBar audience={open.audience} reads={open.reads} />
            {!rows ? (
              <Skeleton className="h-32 rounded-xl" />
            ) : (
              (['notReaders', 'readers'] as const).map((k) => {
                const part = rows.filter((r) => (k === 'readers') === Boolean(r.read_at));
                return (
                  <section key={k} className="flex flex-col gap-2">
                    <h3
                      className={cn(
                        'inline-flex items-center gap-1.5 text-label font-bold',
                        k === 'readers' ? 'text-status-ready' : 'text-status-checking',
                      )}
                    >
                      {k === 'readers' ? (
                        <CircleCheck aria-hidden size={18} />
                      ) : (
                        <Clock aria-hidden size={18} />
                      )}
                      {t(k)} ({part.length})
                    </h3>
                    <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
                      {part.map((r) => (
                        <li
                          key={r.user_id}
                          className="flex items-center justify-between gap-3 px-4 py-2.5"
                        >
                          <span className="text-body">
                            {lt(r.full_name as LocalizedText, locale)}
                          </span>
                          <span className="text-caption tabular-nums text-text-secondary">
                            {r.read_at ? `${fmt.date(r.read_at)} ${fmt.time(r.read_at)}` : '—'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })
            )}
            {msg && (
              <InlineAlert
                tone={msg.tone}
                icon={msg.tone === 'success' ? CircleCheck : TriangleAlert}
                title={msg.text}
              />
            )}
            {!open.archived_at && (
              <div className="flex flex-wrap gap-2">
                {open.reads < open.audience && (
                  <Button
                    size={size}
                    variant="tertiary"
                    icon={BellRing}
                    disabled={!canRemind(open.last_reminded_at, now)}
                    disabledReason={t('remindTooSoon')}
                    onClick={() => void remind(open)}
                  >
                    {t('remind')}
                  </Button>
                )}
                <Button
                  size={size}
                  variant="secondary"
                  icon={Archive}
                  onClick={() => void archive(open)}
                >
                  {t('archive')}
                </Button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

/** لصفحة الموظف: الإعلانات وأولها غير المقروء */
export function AnnouncementFeed() {
  const t = useTranslations('comms.ann');
  const feed = useAnnouncementsFeed();
  if (!feed.data) return <Skeleton className="h-40 rounded-xl" />;
  if (feed.data.length === 0)
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <Megaphone aria-hidden size={36} className="text-primary" />
        <p className="text-card-title font-bold">{t('empty')}</p>
        <p className="text-body text-text-secondary">{t('emptyBody')}</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {feed.data.map((a) => (
        <AnnouncementCard key={a.id} a={a} onRead={feed.reload} />
      ))}
    </div>
  );
}
