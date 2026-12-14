'use client';

import type { Locale } from '@tick/i18n';
import { BookmarkPlus, CopyPlus, Download, Info, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/forms';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { platformError, type PlatformCompany } from '@/lib/platform';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

interface LibraryTemplate {
  id: string;
  name: LocalizedText;
  def: { steps: unknown[] };
  created_at: string;
}

const SELECT =
  'min-h-touch-console w-full rounded-lg border border-border-input bg-surface px-3 text-body';

type Msg = { ok: boolean; text: string } | null;

function Message({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p
      role={msg.ok ? 'status' : 'alert'}
      className={cn(
        'text-label font-semibold',
        msg.ok ? 'text-status-ready' : 'text-status-blocked',
      )}
    >
      {msg.text}
    </p>
  );
}

/** مكتبة قوالب المنصة ونسخ التجهيز: تُحفظ مرة وتُنسخ لأي شركة. */
export default function PlatformTemplatesPage() {
  const t = useTranslations('platform.templates');
  const tp = useTranslations('platform');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const ids = { from: useId(), copyFrom: useId(), copyTo: useId() };
  const lib = useDb<LibraryTemplate[]>(
    'platform-templates',
    (db) =>
      db
        .from('platform_templates')
        .select('id, name, def, created_at')
        .order('created_at', { ascending: false }) as never,
  );
  const companies = useDb<PlatformCompany[]>(
    'platform-companies',
    (db) => db.rpc('platform_companies') as never,
  );
  const [target, setTarget] = useState<Record<string, string>>({});
  const [source, setSource] = useState('');
  const sourceTemplates = useDb<Array<{ id: string; name: LocalizedText; steps: number }>>(
    source ? `platform-company-templates:${source}` : null,
    (db) => db.rpc('platform_company_templates', { p_company: source }) as never,
  );
  const [copy, setCopy] = useState({ from: '', to: '' });
  const [msg, setMsg] = useState<Record<string, Msg>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const say = (key: string, m: Msg) => setMsg((x) => ({ ...x, [key]: m }));
  const fail = (key: string, e: { code?: string; message?: string } | null) =>
    say(key, {
      ok: false,
      text:
        e?.code === '23505'
          ? t('exists')
          : platformError(e) === 'notGranted'
            ? t('needsAccess')
            : tp(`errors.${platformError(e)}`),
    });
  const companyOptions = (companies.data ?? []).map((c) => (
    <option key={c.id} value={c.id}>
      {lt(c.name as LocalizedText, locale)}
    </option>
  ));

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />
      <p className="inline-flex items-start gap-2 text-caption text-text-secondary">
        <Info aria-hidden size={18} className="shrink-0" />
        {t('note')}
      </p>

      <Card className="flex flex-col gap-3 p-4">
        <SectionTitle count={lib.data?.length}>{t('library')}</SectionTitle>
        {!lib.data ? (
          <Skeleton className="h-32" />
        ) : lib.data.length === 0 ? (
          <p className="text-body text-text-secondary">{t('empty')}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {lib.data.map((tpl) => (
              <li key={tpl.id} className="flex flex-col gap-2 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="flex flex-1 flex-col">
                    <span className="font-semibold">{lt(tpl.name, locale)}</span>
                    <span className="text-caption text-text-secondary">
                      {t('steps', { count: tpl.def.steps.length })} · {fmt.date(tpl.created_at)}
                    </span>
                  </span>
                  <label className="sr-only" htmlFor={`install-${tpl.id}`}>
                    {t('installInto')}
                  </label>
                  <select
                    id={`install-${tpl.id}`}
                    className={cn(SELECT, 'w-auto min-w-48')}
                    value={target[tpl.id] ?? ''}
                    onChange={(e) => setTarget({ ...target, [tpl.id]: e.target.value })}
                  >
                    <option value="">{t('installInto')}</option>
                    {companyOptions}
                  </select>
                  <Button
                    size="compact"
                    icon={Download}
                    disabled={!target[tpl.id]}
                    loading={busy === `install:${tpl.id}`}
                    onClick={async () => {
                      setBusy(`install:${tpl.id}`);
                      const { error } = await supabaseBrowser().rpc('platform_template_install', {
                        p_id: tpl.id,
                        p_company: target[tpl.id]!,
                      });
                      setBusy(null);
                      if (error) return fail(tpl.id, error);
                      say(tpl.id, { ok: true, text: t('installed') });
                    }}
                  >
                    {t('install')}
                  </Button>
                  <Button
                    size="compact"
                    variant="ghost"
                    icon={Trash2}
                    onClick={async () => {
                      const { error } = await supabaseBrowser().rpc('platform_template_delete', {
                        p_id: tpl.id,
                      });
                      if (error) return fail(tpl.id, error);
                      lib.reload();
                    }}
                  >
                    {t('delete')}
                  </Button>
                </div>
                <Message msg={msg[tpl.id] ?? null} />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4">
          <SectionTitle>{t('fromCompany')}</SectionTitle>
          <Field htmlFor={ids.from} label={t('pickCompany')}>
            <select
              id={ids.from}
              className={SELECT}
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="" />
              {companyOptions}
            </select>
          </Field>
          {source &&
            (sourceTemplates.error ? (
              <p className="text-label text-status-checking">{t('needsAccess')}</p>
            ) : !sourceTemplates.data ? (
              <Skeleton className="h-24" />
            ) : sourceTemplates.data.length === 0 ? (
              <p className="text-body text-text-secondary">{t('noCompanyTemplates')}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {sourceTemplates.data.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="flex flex-1 flex-col">
                      <span className="font-semibold">{lt(s.name, locale)}</span>
                      <span className="text-caption text-text-secondary">
                        {t('steps', { count: s.steps })}
                      </span>
                    </span>
                    <Button
                      size="compact"
                      variant="secondary"
                      icon={BookmarkPlus}
                      loading={busy === `capture:${s.id}`}
                      onClick={async () => {
                        setBusy(`capture:${s.id}`);
                        const { error } = await supabaseBrowser().rpc('platform_template_capture', {
                          p_company: source,
                          p_template: s.id,
                        });
                        setBusy(null);
                        if (error) return fail('capture', error);
                        say('capture', { ok: true, text: t('savedToLibrary') });
                        lib.reload();
                      }}
                    >
                      {t('saveToLibrary')}
                    </Button>
                  </li>
                ))}
              </ul>
            ))}
          <Message msg={msg.capture ?? null} />
        </Card>

        <Card className="flex flex-col gap-3 p-4">
          <SectionTitle>{t('copyTitle')}</SectionTitle>
          <p className="text-caption text-text-secondary">{t('copyBody')}</p>
          <Field htmlFor={ids.copyFrom} label={t('from')}>
            <select
              id={ids.copyFrom}
              className={SELECT}
              value={copy.from}
              onChange={(e) => setCopy({ ...copy, from: e.target.value })}
            >
              <option value="" />
              {companyOptions}
            </select>
          </Field>
          <Field htmlFor={ids.copyTo} label={t('to')}>
            <select
              id={ids.copyTo}
              className={SELECT}
              value={copy.to}
              onChange={(e) => setCopy({ ...copy, to: e.target.value })}
            >
              <option value="" />
              {companyOptions}
            </select>
          </Field>
          <Message msg={msg.copy ?? null} />
          <Button
            size="console"
            icon={CopyPlus}
            className="self-start"
            disabled={!copy.from || !copy.to}
            loading={busy === 'copy'}
            onClick={async () => {
              if (copy.from === copy.to) return say('copy', { ok: false, text: t('sameCompany') });
              setBusy('copy');
              const { data, error } = await supabaseBrowser().rpc('platform_copy_setup', {
                p_from: copy.from,
                p_to: copy.to,
              });
              setBusy(null);
              if (error || !data) return fail('copy', error);
              say('copy', {
                ok: true,
                text: t('copied', data as { templates: number; roles: number; fields: number }),
              });
            }}
          >
            {t('copy')}
          </Button>
        </Card>
      </div>
    </>
  );
}
