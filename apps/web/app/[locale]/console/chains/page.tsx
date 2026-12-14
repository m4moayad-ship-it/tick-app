'use client';

import { LOCALE_META, LOCALES, type Locale } from '@tick/i18n';
import { chainProblem, CHAIN_RULES } from '@tick/domain';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  CircleCheck,
  Pencil,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { ChainStrip, useChainToday } from '@/components/chain-strip';
import { PageHeader } from '@/components/console/console-shell';
import { Illustration } from '@/components/illustrations';
import { useSession } from '@/components/session-provider';
import { Button, IconButton } from '@/components/ui/button';
import { Field, TextInput } from '@/components/ui/forms';
import {
  Card,
  InlineAlert,
  SectionTitle,
  Skeleton,
  StateMessage,
} from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

const SELECT = 'min-h-touch-console rounded-lg border border-border-input bg-surface px-3';

type ChainRow = {
  id: string;
  name: LocalizedText;
  site_id: string | null;
  chain_stages: Array<{ position: number; template_id: string }>;
};
type Draft = { id: string | null; name: Record<Locale, string>; site: string; stages: string[] };

const EMPTY_NAME: Record<Locale, string> = { ar: '', en: '', ur: '', bn: '', id: '' };

/** اسم السلسلة بكل لغة: العربية إلزامية، والفارغ يأخذ العربية لا الإنجليزية الفارغة. */
function nameForSave(name: Record<Locale, string>): LocalizedText {
  const ar = name.ar.trim();
  const out: LocalizedText = { ar, en: name.en.trim() || ar };
  for (const l of ['ur', 'bn', 'id'] as const) if (name[l].trim()) out[l] = name[l].trim();
  return out;
}

/** سلاسل المراحل اليومية: يراها الجميع، ويعرّفها من يدير القوالب. */
export default function ChainsPage() {
  const t = useTranslations('console.chains');
  const locale = useLocale() as Locale;
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const today = useChainToday();
  const can = useDb<boolean>(co && `can-tpl:${co}`, (db) =>
    db.rpc('i_can', { perm: 'template.manage' }),
  );
  const chains = useDb<ChainRow[]>(
    co && `chains:${co}`,
    (db) =>
      db
        .from('chains')
        .select('id, name, site_id, chain_stages(position, template_id)')
        .eq('company_id', co!)
        .eq('active', true)
        .order('position') as never,
  );
  const templates = useDb<Array<{ id: string; name: LocalizedText }>>(
    co && `tpl-names:${co}`,
    (db) =>
      db
        .from('templates')
        .select('id, name')
        .eq('company_id', co!)
        .eq('active', true)
        .order('created_at') as never,
  );
  const sites = useDb<Array<{ id: string; name: LocalizedText }>>(
    co && `sites:${co}`,
    (db) => db.from('sites').select('id, name').eq('company_id', co!).order('created_at') as never,
  );
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const ids = { name: useId(), site: useId() };

  const save = async () => {
    if (!draft) return;
    const problem = chainProblem(draft.name.ar, draft.stages);
    if (problem) {
      setMsg({ ok: false, text: t(`problem.${problem}`) });
      return;
    }
    setBusy(true);
    const { error } = await supabaseBrowser().rpc('chain_save', {
      p_chain: draft.id,
      p_name: nameForSave(draft.name),
      p_site: draft.site || null,
      p_templates: draft.stages,
    } as never);
    setBusy(false);
    setMsg({ ok: !error, text: error ? t('failed') : t('saved') });
    if (!error) {
      setDraft(null);
      chains.reload();
      today.reload();
    }
  };

  const archive = async (id: string) => {
    const { error } = await supabaseBrowser().rpc('chain_archive', { p_chain: id });
    setMsg({ ok: !error, text: error ? t('failed') : t('archived') });
    if (!error) {
      chains.reload();
      today.reload();
    }
  };

  const move = (i: number, d: -1 | 1) =>
    draft &&
    setDraft({
      ...draft,
      stages: draft.stages.map((s, j) =>
        j === i ? draft.stages[i + d]! : j === i + d ? draft.stages[i]! : s,
      ),
    });

  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          can.data && !draft ? (
            <Button
              size="console"
              icon={Plus}
              onClick={() => {
                setMsg(null);
                setDraft({ id: null, name: { ...EMPTY_NAME }, site: '', stages: [] });
              }}
            >
              {t('new')}
            </Button>
          ) : undefined
        }
      />
      {msg && (
        <InlineAlert
          tone={msg.ok ? 'success' : 'danger'}
          icon={msg.ok ? CircleCheck : TriangleAlert}
          title={msg.text}
        />
      )}

      {draft && (
        <Card as="section" aria-labelledby="chain-form" className="flex flex-col gap-4 p-5">
          <SectionTitle id="chain-form">{draft.id ? t('edit') : t('new')}</SectionTitle>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor={ids.name} label={t('name')}>
              <TextInput
                id={ids.name}
                dir="rtl"
                value={draft.name.ar}
                maxLength={CHAIN_RULES.nameMax}
                placeholder={t('namePlaceholder')}
                onChange={(e) =>
                  setDraft({ ...draft, name: { ...draft.name, ar: e.target.value } })
                }
              />
            </Field>
            <Field htmlFor={ids.site} label={t('site')}>
              <select
                id={ids.site}
                value={draft.site}
                onChange={(e) => setDraft({ ...draft, site: e.target.value })}
                className={SELECT}
              >
                <option value="">{t('allSites')}</option>
                {(sites.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {lt(s.name, locale)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <details className="rounded-lg border border-border p-3" data-testid="chain-names">
            <summary className="cursor-pointer text-label font-semibold">
              {t('otherLanguages')}
            </summary>
            <p className="mt-1 text-caption text-text-secondary">{t('otherLanguagesHint')}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {LOCALES.filter((l) => l !== 'ar').map((l) => (
                <Field
                  key={l}
                  htmlFor={`${ids.name}-${l}`}
                  label={t('nameIn', { lang: LOCALE_META[l].nativeName })}
                >
                  <TextInput
                    id={`${ids.name}-${l}`}
                    lang={l}
                    dir={LOCALE_META[l].dir}
                    value={draft.name[l]}
                    maxLength={CHAIN_RULES.nameMax}
                    onChange={(e) =>
                      setDraft({ ...draft, name: { ...draft.name, [l]: e.target.value } })
                    }
                  />
                </Field>
              ))}
            </div>
          </details>

          <div className="flex flex-col gap-2">
            <p className="text-label font-semibold">{t('stages')}</p>
            <p className="text-caption text-text-secondary">{t('stagesHint')}</p>
            {(templates.data?.length ?? 0) < CHAIN_RULES.stagesMin && (
              <InlineAlert tone="warning" icon={TriangleAlert} title={t('needTemplates')} />
            )}
            <ol className="flex flex-col gap-2">
              {draft.stages.map((id, i) => (
                <li
                  key={`${id}-${i}`}
                  className="flex items-center gap-2 rounded-lg border border-border p-2"
                >
                  <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-label font-bold text-primary tabular-nums">
                    {i + 1}
                  </span>
                  <select
                    aria-label={t('pickTemplate')}
                    value={id}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        stages: draft.stages.map((s, j) => (j === i ? e.target.value : s)),
                      })
                    }
                    className={`${SELECT} min-w-0 flex-1`}
                  >
                    {(templates.data ?? []).map((x) => (
                      <option key={x.id} value={x.id}>
                        {lt(x.name, locale)}
                      </option>
                    ))}
                  </select>
                  <IconButton
                    icon={ArrowUp}
                    size="console"
                    label={t('moveUp')}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  />
                  <IconButton
                    icon={ArrowDown}
                    size="console"
                    label={t('moveDown')}
                    disabled={i === draft.stages.length - 1}
                    onClick={() => move(i, 1)}
                  />
                  <IconButton
                    icon={Trash2}
                    size="console"
                    label={t('remove')}
                    onClick={() =>
                      setDraft({ ...draft, stages: draft.stages.filter((_, j) => j !== i) })
                    }
                  />
                </li>
              ))}
            </ol>
            <Button
              size="console"
              variant="secondary"
              icon={Plus}
              className="self-start"
              disabled={
                draft.stages.length >= CHAIN_RULES.stagesMax ||
                (templates.data ?? []).every((x) => draft.stages.includes(x.id))
              }
              onClick={() => {
                const next = (templates.data ?? []).find((x) => !draft.stages.includes(x.id));
                if (next) setDraft({ ...draft, stages: [...draft.stages, next.id] });
              }}
            >
              {t('addStage')}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="console" icon={Save} loading={busy} onClick={save}>
              {t('save')}
            </Button>
            <Button size="console" variant="ghost" onClick={() => setDraft(null)}>
              {t('cancel')}
            </Button>
          </div>
        </Card>
      )}

      {today.data === null && chains.data === null ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : (chains.data?.length ?? 0) === 0 && !draft ? (
        <StateMessage
          illustration={<Illustration name="empty-tasks" />}
          title={t('emptyTitle')}
          body={t('emptyBody')}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {(today.data ?? []).map((c) => {
            const row = chains.data?.find((x) => x.id === c.id);
            return (
              <div key={c.id} className="flex flex-col gap-2">
                <ChainStrip chain={c} />
                {can.data && row && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="compact"
                      variant="secondary"
                      icon={Pencil}
                      onClick={() => {
                        setMsg(null);
                        setDraft({
                          id: row.id,
                          name: { ...EMPTY_NAME, ...row.name },
                          site: row.site_id ?? '',
                          stages: [...row.chain_stages]
                            .sort((a, b) => a.position - b.position)
                            .map((s) => s.template_id),
                        });
                      }}
                    >
                      {t('edit')}
                    </Button>
                    <Button
                      size="compact"
                      variant="ghost"
                      icon={Archive}
                      onClick={() => archive(row.id)}
                    >
                      {t('archive')}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
