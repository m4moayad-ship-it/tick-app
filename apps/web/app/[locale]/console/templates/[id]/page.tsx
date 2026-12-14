'use client';

import { formDefProblem, scaleQuantity, toStockQty, type FormField } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CircleAlert,
  FilePen,
  GripVertical,
  History,
  ImageUp,
  Plus,
  Save,
  Send,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import {
  AddFieldButtons,
  FIELD_ICON,
  FormFieldEditor,
  newField,
} from '@/components/console/form-field-editor';
import { SidePanel } from '@/components/console/side-panel';
import { useSession } from '@/components/session-provider';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Switch, TextArea, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { compressImage, extensionOf } from '@/lib/image';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { assetUrl, unitDef, useUnitLabel, type Unit } from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Text = { ar: string; en?: string };
type Media = { kind: 'image' | 'video' | 'audio'; path: string };
interface StepDraft {
  key: string;
  title: Text;
  instructions: Text;
  photo_hint: Text;
  needs_photo: boolean;
  expected_minutes: number;
  media_icon: string;
  media: Media[];
  form: FormField[];
}
interface ReqDraft {
  key: string;
  kind:
    | 'material'
    | 'condition_photo'
    | 'site_check'
    | 'predecessor'
    | 'asset'
    | 'permit'
    | 'person_qualification';
  item_id?: string;
  qty_per_size?: number;
  unit_id?: string;
  label?: Text;
  predecessor_template_id?: string;
  asset_kind?: string;
  asset_id?: string;
  doc_type_id?: string;
}
const ASSET_KINDS = [
  'pot',
  'burner',
  'oven',
  'fridge',
  'vehicle',
  'probe',
  'tool',
  'ppe',
  'platform',
  'other',
] as const;
interface Settings {
  department_id: string;
  size_unit: Text;
  default_size: number;
  approval_chain: string[];
  needs_final_photo: boolean;
}
type Version = Tables<'template_versions'>;
type Item = Pick<Tables<'items'>, 'id' | 'name' | 'unit_id'> & {
  item_units: Array<{ unit_id: string; factor: number }>;
};

const MEDIA_ICONS = [
  'checklist',
  'pot',
  'rice',
  'meat',
  'thermometer',
  'box',
  'truck',
  'handover',
  'clean',
  'tool',
] as const;
const key = () => crypto.randomUUID();
const text = (x: unknown): Text => ({
  ar: (x as Text | null)?.ar ?? '',
  en: (x as Text | null)?.en ?? '',
});
const clean = (x: Text) =>
  x.ar.trim() ? { ar: x.ar.trim(), ...(x.en?.trim() ? { en: x.en.trim() } : {}) } : null;

/** منشئ القوالب (البرومبت §10.8.3) بالمعاينة الحية والكميات حسب الحجم، على القاعدة. */
export default function TemplateBuilderPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const tpl = useDb<Tables<'templates'>>(co && `tpl:${id}`, (db) =>
    db.from('templates').select('*').eq('id', id).single(),
  );
  const versions = useDb<Version[]>(co && `tpl-versions:${id}`, (db) =>
    db
      .from('template_versions')
      .select('*')
      .eq('template_id', id)
      .order('version', { ascending: false }),
  );
  const working =
    versions.data?.find((v) => v.status === 'draft') ??
    versions.data?.find((v) => v.status === 'published');
  const steps = useDb<Tables<'template_steps'>[]>(
    working ? `tpl-steps:${working.id}` : null,
    (db) => db.from('template_steps').select('*').eq('version_id', working!.id).order('position'),
  );
  const reqs = useDb<Tables<'template_requirements'>[]>(
    working ? `tpl-reqs:${working.id}` : null,
    (db) =>
      db.from('template_requirements').select('*').eq('version_id', working!.id).order('position'),
  );
  const canManage = useDb<boolean>(co && `can-template:${co}`, (db) =>
    db.rpc('i_can', { perm: 'template.manage' }),
  );
  const reload = () => {
    tpl.reload();
    versions.reload();
  };

  if (tpl.error || versions.error)
    return <InlineAlert tone="danger" icon={CircleAlert} title={t('errors.notFound')} />;
  if (!tpl.data || !versions.data || !working || !steps.data || !reqs.data)
    return <Skeleton className="h-[32rem] rounded-lg" />;
  return (
    <Builder
      key={`${working.id}:${working.status}`}
      template={tpl.data}
      version={working}
      versions={versions.data}
      steps={steps.data}
      reqs={reqs.data}
      canManage={Boolean(canManage.data)}
      onReload={reload}
    />
  );
}

function Builder({
  template,
  version,
  versions,
  steps: initialSteps,
  reqs: initialReqs,
  canManage,
  onReload,
}: {
  template: Tables<'templates'>;
  version: Version;
  versions: Version[];
  steps: Tables<'template_steps'>[];
  reqs: Tables<'template_requirements'>[];
  canManage: boolean;
  onReload: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const { session } = useSession();
  const co = session!.company!.id;
  const items = useDb<Item[]>(
    `items-tpl:${co}`,
    (db) =>
      db
        .from('items')
        .select('id, name, unit_id, item_units(unit_id, factor)')
        .eq('company_id', co)
        .eq('active', true)
        .order('created_at') as never,
  );
  const units = useDb<Unit[]>(`units:${co}`, (db) =>
    db.from('units').select('*').eq('company_id', co),
  );
  const roles = useDb<Tables<'roles'>[]>(`roles-min:${co}`, (db) =>
    db.from('roles').select('*').eq('company_id', co).order('created_at'),
  );
  const departments = useDb<Tables<'departments'>[]>(`departments:${co}`, (db) =>
    db.from('departments').select('*').eq('company_id', co).order('created_at'),
  );
  const others = useDb<Pick<Tables<'templates'>, 'id' | 'name'>[]>(`tpl-names:${co}`, (db) =>
    db.from('templates').select('id, name').eq('company_id', co).neq('id', template.id),
  );
  const assets = useDb<Tables<'assets'>[]>(`assets:${co}`, (db) =>
    db.from('assets').select('*').eq('company_id', co).eq('active', true).order('code'),
  );
  const docTypes = useDb<Tables<'document_types'>[]>(`doc-types:${co}`, (db) =>
    db.from('document_types').select('*').eq('company_id', co).order('created_at'),
  );
  const unitLabel = useUnitLabel(units.data);
  const editable = canManage && version.status === 'draft';

  const [name, setName] = useState<Text>(text(template.name));
  const [settings, setSettings] = useState<Settings>({
    department_id: template.department_id ?? '',
    size_unit: text(version.size_unit),
    default_size: Number(version.default_size),
    approval_chain: version.approval_chain,
    needs_final_photo: version.needs_final_photo,
  });
  const [steps, setSteps] = useState<StepDraft[]>(() =>
    initialSteps.map((s) => ({
      key: s.id,
      title: text(s.title),
      instructions: text(s.instructions),
      photo_hint: text(s.photo_hint),
      needs_photo: s.needs_photo,
      expected_minutes: s.expected_minutes,
      media_icon: s.media_icon ?? 'checklist',
      media: s.media as Media[],
      form: s.form as unknown as FormField[],
    })),
  );
  const [reqs, setReqs] = useState<ReqDraft[]>(() =>
    initialReqs.map((r) => ({
      key: r.id,
      kind: r.kind as ReqDraft['kind'],
      item_id: r.item_id ?? undefined,
      qty_per_size: r.qty_per_size === null ? undefined : Number(r.qty_per_size),
      unit_id: r.unit_id ?? undefined,
      label: r.label ? text(r.label) : undefined,
      predecessor_template_id: r.predecessor_template_id ?? undefined,
      asset_kind: r.asset_kind ?? undefined,
      asset_id: r.asset_id ?? undefined,
      doc_type_id: r.doc_type_id ?? undefined,
    })),
  );
  const [sel, setSel] = useState(0);
  const [tab, setTab] = useState<'step' | 'requirements' | 'settings'>('step');
  const [dirty, setDirty] = useState(false);
  const [previewSize, setPreviewSize] = useState(Number(version.default_size));
  const [publishing, setPublishing] = useState(false);
  const [history, setHistory] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | 'invalid_form_def' | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const step = steps[sel];

  const touch = () => setDirty(true);
  const updateStep = (patch: Partial<StepDraft>) => {
    setSteps(steps.map((s, i) => (i === sel ? { ...s, ...patch } : s)));
    touch();
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= steps.length) return;
    const next = [...steps];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m!);
    setSteps(next);
    setSel(to);
    touch();
  };
  const setReq = (k: string, patch: Partial<ReqDraft>) => {
    setReqs(reqs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
    touch();
  };
  const formProblem = steps.map((s) => formDefProblem(s.form)).find(Boolean);

  const save = async () => {
    if (formProblem) {
      setError('invalid_form_def');
      return false;
    }
    setBusy(true);
    setError(null);
    const { error: e } = await rpc('tpl_save_draft', {
      p_version: version.id,
      p_name: clean(name) ?? { ar: name.ar },
      p_settings: { ...settings, size_unit: clean(settings.size_unit) ?? { ar: '—' } },
      p_steps: steps.map((s) => ({
        title: clean(s.title) ?? { ar: t('console.builder.untitled') },
        instructions: clean(s.instructions),
        photo_hint: clean(s.photo_hint),
        needs_photo: s.needs_photo,
        expected_minutes: s.expected_minutes,
        media_icon: s.media_icon,
        media: s.media,
        form: s.form,
      })),
      p_requirements: reqs
        .filter((r) =>
          r.kind === 'material'
            ? r.item_id && r.qty_per_size
            : r.kind === 'predecessor'
              ? r.predecessor_template_id
              : r.kind === 'asset'
                ? r.asset_kind || r.asset_id
                : r.kind === 'person_qualification'
                  ? r.doc_type_id
                  : r.label?.ar.trim(),
        )
        .map((r) => ({
          kind: r.kind,
          item_id: r.item_id,
          qty_per_size: r.qty_per_size,
          unit_id: r.unit_id,
          label: r.label ? clean(r.label) : null,
          predecessor_template_id: r.predecessor_template_id,
          asset_kind: r.asset_kind,
          asset_id: r.asset_id,
          doc_type_id: r.doc_type_id,
        })),
    });
    setBusy(false);
    if (e) {
      setError(e.code);
      return false;
    }
    setDirty(false);
    return true;
  };

  const materials = reqs.filter((r) => r.kind === 'material');
  const cleanPhoto = reqs.find((r) => r.kind === 'condition_photo');
  const siteChecks = reqs.filter((r) => r.kind === 'site_check');
  const predecessor = reqs.find((r) => r.kind === 'predecessor');
  const published = versions.find((v) => v.status === 'published');
  const nextVersion = version.status === 'draft' ? version.version : version.version + 1;
  const select = 'min-h-touch-console w-full rounded-lg border border-border-input bg-surface px-3';
  const PreviewIcon = FIELD_ICON;

  return (
    <>
      <PageHeader
        title={lt((clean(name) ?? name) as LocalizedText, locale) || t('console.builder.untitled')}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-caption font-semibold',
                version.status === 'draft'
                  ? 'bg-badge-checking-bg text-badge-checking-fg'
                  : 'bg-badge-ready-bg text-badge-ready-fg',
              )}
            >
              {dirty
                ? t('console.builder.unsaved')
                : version.status === 'draft'
                  ? t('console.templates.draft')
                  : t('console.templates.published')}{' '}
              · {t('console.templates.versionShort', { version: version.version })}
            </span>
            {t('console.builder.runningNote')}
          </span>
        }
        actions={
          <>
            <Button size="console" variant="ghost" icon={History} onClick={() => setHistory(true)}>
              {t('console.builder.history')}
            </Button>
            {canManage && version.status !== 'draft' && (
              <Button
                size="console"
                icon={FilePen}
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  const { error: e } = await rpc('tpl_new_draft', { p_template: template.id });
                  setBusy(false);
                  if (e) return setError(e.code);
                  onReload();
                }}
              >
                {t('console.builder.newDraft', { version: nextVersion })}
              </Button>
            )}
            {editable && (
              <>
                <Button
                  size="console"
                  variant="secondary"
                  icon={dirty ? Save : Check}
                  loading={busy}
                  disabled={!dirty}
                  onClick={save}
                >
                  {dirty ? t('console.builder.saveDraft') : t('console.common.saved')}
                </Button>
                <Button
                  size="console"
                  icon={Send}
                  disabled={!steps.length}
                  onClick={() => setPublishing(true)}
                >
                  {t('console.builder.publish', { version: nextVersion })}
                </Button>
              </>
            )}
          </>
        }
      />
      {(error || formProblem) && (
        <InlineAlert
          tone="danger"
          icon={CircleAlert}
          title={
            error && error !== 'invalid_form_def'
              ? t(`run.errors.${error}`)
              : t('console.builder.formProblem')
          }
        />
      )}
      {version.status !== 'draft' && published && (
        <InlineAlert
          tone="info"
          icon={Check}
          title={t('console.builder.readOnly', { version: published.version })}
        />
      )}

      <div className="grid gap-4 xl:grid-cols-[16rem_1fr_20rem]">
        <Card as="section" aria-labelledby="steps" className="flex flex-col gap-2 p-3">
          <h2 id="steps" className="px-1 text-card-title font-bold">
            {t('console.panel.steps')}
          </h2>
          <ol className="flex flex-col gap-1.5">
            {steps.map((s, i) => (
              <li
                key={s.key}
                draggable={editable}
                onDragStart={() => setDragFrom(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragFrom !== null) move(dragFrom, i);
                  setDragFrom(null);
                }}
                className={cn(
                  'group flex items-center gap-1 rounded-lg border',
                  i === sel ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                )}
              >
                {editable && (
                  <GripVertical
                    aria-hidden
                    size={18}
                    className="ms-1 shrink-0 cursor-grab text-text-tertiary"
                  />
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSel(i);
                    setTab('step');
                  }}
                  aria-current={i === sel ? 'step' : undefined}
                  className="flex min-h-touch-console flex-1 items-center gap-2 px-1 text-start text-label font-semibold"
                >
                  <span className="tabular-nums text-text-tertiary">{i + 1}</span>
                  <span className="line-clamp-1">
                    {lt((clean(s.title) ?? { ar: '' }) as LocalizedText, locale) ||
                      t('console.builder.untitled')}
                  </span>
                  {s.needs_photo && (
                    <Camera aria-hidden size={14} className="shrink-0 text-text-tertiary" />
                  )}
                </button>
                {editable && (
                  <span className="flex flex-col opacity-60 group-hover:opacity-100">
                    <button
                      type="button"
                      aria-label={t('console.builder.moveUp')}
                      onClick={() => move(i, i - 1)}
                      className="px-1"
                    >
                      <ArrowUp aria-hidden size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label={t('console.builder.moveDown')}
                      onClick={() => move(i, i + 1)}
                      className="px-1"
                    >
                      <ArrowDown aria-hidden size={14} />
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
          {editable && (
            <Button
              size="console"
              variant="tertiary"
              icon={Plus}
              onClick={() => {
                setSteps([
                  ...steps,
                  {
                    key: key(),
                    title: { ar: '' },
                    instructions: { ar: '' },
                    photo_hint: { ar: '' },
                    needs_photo: false,
                    expected_minutes: 10,
                    media_icon: 'checklist',
                    media: [],
                    form: [],
                  },
                ]);
                setSel(steps.length);
                setTab('step');
                touch();
              }}
            >
              {t('console.builder.addStep')}
            </Button>
          )}
        </Card>

        <Card as="section" className="flex min-w-0 flex-col">
          <div role="tablist" className="flex gap-1 border-b border-border px-3">
            {(['step', 'requirements', 'settings'] as const).map((k) => (
              <button
                key={k}
                role="tab"
                type="button"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  'min-h-touch-console border-b-2 px-3 text-label font-semibold',
                  tab === k
                    ? 'border-primary text-primary'
                    : 'border-transparent text-text-secondary',
                )}
              >
                {t(`console.builder.tabs.${k}`)}
              </button>
            ))}
          </div>
          <fieldset disabled={!editable} className="contents">
            {tab === 'step' && !step && (
              <p className="p-4 text-label text-text-secondary">{t('console.builder.noSteps')}</p>
            )}
            {tab === 'step' && step && (
              <div className="flex flex-col gap-5 p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field htmlFor="title-ar" label={t('console.builder.titleAr')}>
                    <TextInput
                      id="title-ar"
                      dir="rtl"
                      value={step.title.ar}
                      onChange={(e) => updateStep({ title: { ...step.title, ar: e.target.value } })}
                    />
                  </Field>
                  <Field htmlFor="title-en" label={t('console.builder.titleEn')}>
                    <TextInput
                      id="title-en"
                      dir="ltr"
                      value={step.title.en ?? ''}
                      onChange={(e) => updateStep({ title: { ...step.title, en: e.target.value } })}
                    />
                  </Field>
                  <Field htmlFor="ins-ar" label={t('console.builder.instructionsAr')}>
                    <TextArea
                      id="ins-ar"
                      dir="rtl"
                      value={step.instructions.ar}
                      onChange={(e) =>
                        updateStep({ instructions: { ...step.instructions, ar: e.target.value } })
                      }
                    />
                  </Field>
                  <Field htmlFor="ins-en" label={t('console.builder.instructionsEn')}>
                    <TextArea
                      id="ins-en"
                      dir="ltr"
                      value={step.instructions.en ?? ''}
                      onChange={(e) =>
                        updateStep({ instructions: { ...step.instructions, en: e.target.value } })
                      }
                    />
                  </Field>
                </div>
                <p className="text-caption text-text-secondary">
                  {t('console.builder.otherLanguages')}
                </p>
                <div className="grid gap-4 md:grid-cols-2">
                  <Field htmlFor="minutes" label={t('console.builder.expected')}>
                    <TextInput
                      id="minutes"
                      type="number"
                      lang="en"
                      min={0}
                      value={step.expected_minutes}
                      onChange={(e) =>
                        updateStep({ expected_minutes: Math.max(0, Number(e.target.value)) })
                      }
                    />
                  </Field>
                  <div className="flex items-end">
                    <Switch
                      icon={Camera}
                      checked={step.needs_photo}
                      onChange={(v) => updateStep({ needs_photo: v })}
                      label={t('console.builder.needsPhoto')}
                    />
                  </div>
                  {step.needs_photo && (
                    <Field
                      htmlFor="hint"
                      label={t('console.builder.photoHint')}
                      hint={t('console.builder.photoHintHelp')}
                    >
                      <TextInput
                        id="hint"
                        value={step.photo_hint.ar}
                        onChange={(e) =>
                          updateStep({ photo_hint: { ...step.photo_hint, ar: e.target.value } })
                        }
                      />
                    </Field>
                  )}
                </div>

                <section
                  aria-labelledby="media"
                  className="flex flex-col gap-3 border-t border-border pt-4"
                >
                  <h3 id="media" className="text-card-title font-bold">
                    {t('console.builder.media')}
                  </h3>
                  <p className="text-caption text-text-secondary">
                    {t('console.builder.mediaHint')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="media-icon" className="sr-only">
                      {t('console.builder.mediaIcon')}
                    </label>
                    <select
                      id="media-icon"
                      value={step.media_icon}
                      onChange={(e) => updateStep({ media_icon: e.target.value })}
                      className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
                    >
                      {MEDIA_ICONS.map((m) => (
                        <option key={m} value={m}>
                          {t(`console.builder.icons.${m}`)}
                        </option>
                      ))}
                    </select>
                    {editable && (
                      <label className="inline-flex min-h-touch-console cursor-pointer items-center gap-2 rounded-lg border border-border-input bg-surface px-4 text-label font-semibold hover:bg-bg">
                        <ImageUp aria-hidden size={20} />
                        {t('console.builder.uploadMedia')}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,audio/mpeg,audio/mp4,audio/webm"
                          className="sr-only"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            const kind: Media['kind'] = file.type.startsWith('video')
                              ? 'video'
                              : file.type.startsWith('audio')
                                ? 'audio'
                                : 'image';
                            const body =
                              kind === 'image' ? await compressImage(file, 'photo') : file;
                            const ext =
                              body === file
                                ? (file.name.split('.').pop()?.toLowerCase() ?? 'bin')
                                : extensionOf(body);
                            const path = `${co}/templates/${template.id}/${crypto.randomUUID()}.${ext}`;
                            const up = await supabaseBrowser()
                              .storage.from('company-assets')
                              .upload(path, body, { contentType: body.type });
                            if (up.error) return setError('failed');
                            updateStep({
                              media: [...step.media.filter((m) => m.kind !== kind), { kind, path }],
                            });
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {step.media.length > 0 && (
                    <ul className="flex flex-wrap gap-2">
                      {step.media.map((m) => (
                        <li
                          key={m.path}
                          className="inline-flex items-center gap-2 rounded-full bg-bg px-3 py-1 text-caption ring-1 ring-border"
                        >
                          {t(`console.builder.mediaKinds.${m.kind}`)}
                          {editable && (
                            <IconButton
                              size="compact"
                              icon={Trash2}
                              label={t('console.builder.removeMedia')}
                              onClick={() =>
                                updateStep({ media: step.media.filter((x) => x.path !== m.path) })
                              }
                            />
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section
                  aria-labelledby="form"
                  className="flex flex-col gap-3 border-t border-border pt-4"
                >
                  <h3 id="form" className="text-card-title font-bold">
                    {t('console.builder.form')}
                  </h3>
                  <p className="text-caption text-text-secondary">
                    {t('console.builder.formHint')}
                  </p>
                  <ul className="flex flex-col gap-2">
                    {step.form.map((f, i) => (
                      <FormFieldEditor
                        key={f.id}
                        field={f}
                        onChange={(nf) =>
                          updateStep({ form: step.form.map((x) => (x.id === f.id ? nf : x)) })
                        }
                        onRemove={() =>
                          updateStep({ form: step.form.filter((x) => x.id !== f.id) })
                        }
                        onMove={(dir) => {
                          const to = i + dir;
                          if (to < 0 || to >= step.form.length) return;
                          const next = [...step.form];
                          [next[i], next[to]] = [next[to]!, next[i]!];
                          updateStep({ form: next });
                        }}
                      />
                    ))}
                  </ul>
                  {editable && (
                    <AddFieldButtons
                      onAdd={(type) =>
                        updateStep({
                          form: [
                            ...step.form,
                            newField(type, step.form, t(`console.builder.fields.${type}`)),
                          ],
                        })
                      }
                    />
                  )}
                </section>
                {editable && (
                  <Button
                    size="console"
                    variant="ghost"
                    icon={Trash2}
                    className="self-start"
                    onClick={() => {
                      setSteps(steps.filter((_, i) => i !== sel));
                      setSel(Math.max(0, sel - 1));
                      touch();
                    }}
                  >
                    {t('console.builder.removeStep')}
                  </Button>
                )}
              </div>
            )}

            {tab === 'requirements' && (
              <div className="flex flex-col gap-6 p-4">
                <Field
                  htmlFor="psize"
                  label={t('console.builder.previewSize', {
                    unit: lt((clean(settings.size_unit) ?? { ar: '—' }) as LocalizedText, locale),
                  })}
                >
                  <TextInput
                    id="psize"
                    type="number"
                    lang="en"
                    min={1}
                    value={previewSize}
                    onChange={(e) => setPreviewSize(Math.max(1, Number(e.target.value)))}
                    className="w-40"
                  />
                </Field>
                <section className="flex flex-col gap-2">
                  <h3 className="text-card-title font-bold">{t('groups.materials')}</h3>
                  <ul className="divide-y divide-border">
                    {materials.map((r) => {
                      const item = items.data?.find((x) => x.id === r.item_id);
                      const stock = units.data?.find((u) => u.id === item?.unit_id);
                      const factors = Object.fromEntries(
                        (item?.item_units ?? []).map((f) => [f.unit_id, Number(f.factor)]),
                      );
                      const choices = stock
                        ? (units.data ?? []).filter(
                            (u) => toStockQty(1, unitDef(u), unitDef(stock), factors) !== null,
                          )
                        : [];
                      const unit = units.data?.find((u) => u.id === (r.unit_id ?? item?.unit_id));
                      const perStock =
                        unit && stock && r.qty_per_size
                          ? toStockQty(r.qty_per_size, unitDef(unit), unitDef(stock), factors)
                          : null;
                      return (
                        <li
                          key={r.key}
                          className="grid gap-2 py-3 md:grid-cols-[1fr_7rem_7rem_auto_auto] md:items-end"
                        >
                          <Field htmlFor={`mi-${r.key}`} label={t('console.inventory.item')}>
                            <select
                              id={`mi-${r.key}`}
                              value={r.item_id ?? ''}
                              onChange={(e) =>
                                setReq(r.key, {
                                  item_id: e.target.value,
                                  unit_id: items.data?.find((x) => x.id === e.target.value)
                                    ?.unit_id,
                                })
                              }
                              className={select}
                            >
                              <option value="">—</option>
                              {(items.data ?? []).map((x) => (
                                <option key={x.id} value={x.id}>
                                  {lt(x.name as LocalizedText, locale)}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field htmlFor={`mq-${r.key}`} label={t('console.builder.qtyPerSize')}>
                            <TextInput
                              id={`mq-${r.key}`}
                              type="number"
                              lang="en"
                              min={0}
                              step="any"
                              value={r.qty_per_size ?? ''}
                              onChange={(e) =>
                                setReq(r.key, {
                                  qty_per_size:
                                    e.target.value === '' ? undefined : Number(e.target.value),
                                })
                              }
                            />
                          </Field>
                          <Field htmlFor={`mu-${r.key}`} label={t('receive.steps.unit')}>
                            <select
                              id={`mu-${r.key}`}
                              value={r.unit_id ?? ''}
                              onChange={(e) => setReq(r.key, { unit_id: e.target.value })}
                              className={select}
                            >
                              {choices.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {unitLabel(u.id)}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <span className="pb-3 text-end text-label font-bold tabular-nums">
                            {perStock !== null
                              ? `${fmt.number(scaleQuantity(perStock, previewSize))} ${unitLabel(stock?.id)}`
                              : '—'}
                          </span>
                          {editable && (
                            <IconButton
                              size="compact"
                              icon={Trash2}
                              label={t('console.builder.removeRequirement')}
                              onClick={() => {
                                setReqs(reqs.filter((x) => x.key !== r.key));
                                touch();
                              }}
                              className="mb-2"
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {editable && (
                    <Button
                      size="console"
                      variant="tertiary"
                      icon={Plus}
                      className="self-start"
                      onClick={() => {
                        setReqs([...reqs, { key: key(), kind: 'material' }]);
                        touch();
                      }}
                    >
                      {t('console.builder.addMaterial')}
                    </Button>
                  )}
                  <p className="rounded-lg bg-primary-subtle p-3 text-label text-primary">
                    {t('console.builder.scaleNote', {
                      size: fmt.number(previewSize),
                      unit: lt((clean(settings.size_unit) ?? { ar: '—' }) as LocalizedText, locale),
                    })}
                  </p>
                </section>

                <section className="flex flex-col gap-3 border-t border-border pt-4">
                  <h3 className="text-card-title font-bold">{t('console.builder.otherReqs')}</h3>
                  <Switch
                    icon={Camera}
                    checked={Boolean(cleanPhoto)}
                    onChange={(v) => {
                      setReqs(
                        v
                          ? [
                              ...reqs,
                              {
                                key: key(),
                                kind: 'condition_photo',
                                label: { ar: t('readiness.cleanPhoto') },
                              },
                            ]
                          : reqs.filter((r) => r.kind !== 'condition_photo'),
                      );
                      touch();
                    }}
                    label={t('console.builder.needsCleanPhoto')}
                  />
                  {cleanPhoto && (
                    <Field htmlFor="cp-label" label={t('console.builder.cleanPhotoLabel')}>
                      <TextInput
                        id="cp-label"
                        value={cleanPhoto.label?.ar ?? ''}
                        onChange={(e) =>
                          setReq(cleanPhoto.key, {
                            label: { ...cleanPhoto.label, ar: e.target.value },
                          })
                        }
                      />
                    </Field>
                  )}
                  <div className="flex flex-col gap-2">
                    <span className="text-label font-semibold">
                      {t('console.builder.siteChecks')}
                    </span>
                    <p className="text-caption text-text-secondary">
                      {t('console.builder.siteChecksHint')}
                    </p>
                    {siteChecks.map((r) => (
                      <div key={r.key} className="flex items-center gap-2">
                        <TextInput
                          aria-label={t('console.builder.siteCheck')}
                          value={r.label?.ar ?? ''}
                          onChange={(e) =>
                            setReq(r.key, { label: { ...r.label, ar: e.target.value } })
                          }
                        />
                        {editable && (
                          <IconButton
                            size="compact"
                            icon={Trash2}
                            label={t('console.builder.removeRequirement')}
                            onClick={() => {
                              setReqs(reqs.filter((x) => x.key !== r.key));
                              touch();
                            }}
                          />
                        )}
                      </div>
                    ))}
                    {editable && (
                      <Button
                        size="console"
                        variant="tertiary"
                        icon={Plus}
                        className="self-start"
                        onClick={() => {
                          setReqs([...reqs, { key: key(), kind: 'site_check', label: { ar: '' } }]);
                          touch();
                        }}
                      >
                        {t('console.builder.addSiteCheck')}
                      </Button>
                    )}
                  </div>
                  <Field
                    htmlFor="pre"
                    label={t('console.builder.predecessor')}
                    hint={t('console.builder.predecessorHint')}
                  >
                    <select
                      id="pre"
                      value={predecessor?.predecessor_template_id ?? ''}
                      onChange={(e) => {
                        const rest = reqs.filter((r) => r.kind !== 'predecessor');
                        setReqs(
                          e.target.value
                            ? [
                                ...rest,
                                {
                                  key: key(),
                                  kind: 'predecessor',
                                  predecessor_template_id: e.target.value,
                                },
                              ]
                            : rest,
                        );
                        touch();
                      }}
                      className={select}
                    >
                      <option value="">{t('console.builder.noPredecessor')}</option>
                      {(others.data ?? []).map((o) => (
                        <option key={o.id} value={o.id}>
                          {lt(o.name as LocalizedText, locale)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </section>

                <section className="flex flex-col gap-3 border-t border-border pt-4">
                  <h3 className="text-card-title font-bold">{t('groups.tools')}</h3>
                  <p className="text-caption text-text-secondary">
                    {t('console.builder.assetsHint')}
                  </p>
                  {reqs
                    .filter((r) => r.kind === 'asset')
                    .map((r) => (
                      <div
                        key={r.key}
                        className="grid gap-2 md:grid-cols-[10rem_1fr_auto] md:items-end"
                      >
                        <Field htmlFor={`ak-${r.key}`} label={t('console.assets.kind')}>
                          <select
                            id={`ak-${r.key}`}
                            value={r.asset_kind ?? ''}
                            onChange={(e) =>
                              setReq(r.key, { asset_kind: e.target.value, asset_id: undefined })
                            }
                            className={select}
                          >
                            {ASSET_KINDS.map((k) => (
                              <option key={k} value={k}>
                                {t(`assetKinds.${k}`)}
                              </option>
                            ))}
                          </select>
                        </Field>
                        <Field htmlFor={`ai-${r.key}`} label={t('console.builder.specificAsset')}>
                          <select
                            id={`ai-${r.key}`}
                            value={r.asset_id ?? ''}
                            onChange={(e) =>
                              setReq(r.key, { asset_id: e.target.value || undefined })
                            }
                            className={select}
                          >
                            <option value="">{t('console.builder.anyOfKind')}</option>
                            {(assets.data ?? [])
                              .filter((a) => a.kind === r.asset_kind)
                              .map((a) => (
                                <option key={a.id} value={a.id}>
                                  {lt(a.name as LocalizedText, locale)} · {a.code}
                                </option>
                              ))}
                          </select>
                        </Field>
                        {editable && (
                          <IconButton
                            size="compact"
                            icon={Trash2}
                            label={t('console.builder.removeRequirement')}
                            onClick={() => {
                              setReqs(reqs.filter((x) => x.key !== r.key));
                              touch();
                            }}
                            className="mb-2"
                          />
                        )}
                      </div>
                    ))}
                  {editable && (
                    <Button
                      size="console"
                      variant="tertiary"
                      icon={Plus}
                      className="self-start"
                      onClick={() => {
                        setReqs([...reqs, { key: key(), kind: 'asset', asset_kind: 'tool' }]);
                        touch();
                      }}
                    >
                      {t('console.builder.addAsset')}
                    </Button>
                  )}
                </section>

                <section className="flex flex-col gap-3 border-t border-border pt-4">
                  <h3 className="text-card-title font-bold">{t('groups.person')}</h3>
                  <p className="text-caption text-text-secondary">
                    {t('console.builder.qualificationsHint')}
                  </p>
                  {reqs
                    .filter((r) => r.kind === 'person_qualification')
                    .map((r) => (
                      <div key={r.key} className="flex items-end gap-2">
                        <Field htmlFor={`dq-${r.key}`} label={t('console.people.docType')}>
                          <select
                            id={`dq-${r.key}`}
                            value={r.doc_type_id ?? ''}
                            onChange={(e) => setReq(r.key, { doc_type_id: e.target.value })}
                            className={select}
                          >
                            <option value="">—</option>
                            {(docTypes.data ?? []).map((d) => (
                              <option key={d.id} value={d.id}>
                                {lt(d.name as LocalizedText, locale)}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {editable && (
                          <IconButton
                            size="compact"
                            icon={Trash2}
                            label={t('console.builder.removeRequirement')}
                            onClick={() => {
                              setReqs(reqs.filter((x) => x.key !== r.key));
                              touch();
                            }}
                            className="mb-2"
                          />
                        )}
                      </div>
                    ))}
                  {editable && (
                    <Button
                      size="console"
                      variant="tertiary"
                      icon={Plus}
                      className="self-start"
                      disabled={!docTypes.data?.length}
                      onClick={() => {
                        setReqs([
                          ...reqs,
                          {
                            key: key(),
                            kind: 'person_qualification',
                            doc_type_id: docTypes.data?.[0]?.id,
                          },
                        ]);
                        touch();
                      }}
                    >
                      {t('console.builder.addQualification')}
                    </Button>
                  )}
                </section>

                <section className="flex flex-col gap-3 border-t border-border pt-4">
                  <h3 className="text-card-title font-bold">{t('console.builder.permits')}</h3>
                  <p className="text-caption text-text-secondary">
                    {t('console.builder.permitsHint')}
                  </p>
                  {reqs
                    .filter((r) => r.kind === 'permit')
                    .map((r) => (
                      <div key={r.key} className="flex items-center gap-2">
                        <TextInput
                          aria-label={t('console.builder.permitLabel')}
                          value={r.label?.ar ?? ''}
                          placeholder={t('console.builder.permitPlaceholder')}
                          onChange={(e) =>
                            setReq(r.key, { label: { ...r.label, ar: e.target.value } })
                          }
                        />
                        {editable && (
                          <IconButton
                            size="compact"
                            icon={Trash2}
                            label={t('console.builder.removeRequirement')}
                            onClick={() => {
                              setReqs(reqs.filter((x) => x.key !== r.key));
                              touch();
                            }}
                          />
                        )}
                      </div>
                    ))}
                  {editable && (
                    <Button
                      size="console"
                      variant="tertiary"
                      icon={Plus}
                      className="self-start"
                      onClick={() => {
                        setReqs([...reqs, { key: key(), kind: 'permit', label: { ar: '' } }]);
                        touch();
                      }}
                    >
                      {t('console.builder.addPermit')}
                    </Button>
                  )}
                </section>
              </div>
            )}

            {tab === 'settings' && (
              <div className="flex flex-col gap-5 p-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <Field htmlFor="tn-ar" label={t('console.company.nameAr')}>
                    <TextInput
                      id="tn-ar"
                      dir="rtl"
                      value={name.ar}
                      onChange={(e) => {
                        setName({ ...name, ar: e.target.value });
                        touch();
                      }}
                    />
                  </Field>
                  <Field htmlFor="tn-en" label={t('console.company.nameEn')}>
                    <TextInput
                      id="tn-en"
                      dir="ltr"
                      value={name.en ?? ''}
                      onChange={(e) => {
                        setName({ ...name, en: e.target.value });
                        touch();
                      }}
                    />
                  </Field>
                  <Field
                    htmlFor="su-ar"
                    label={t('console.builder.sizeUnitAr')}
                    hint={t('console.builder.sizeUnitHint')}
                  >
                    <TextInput
                      id="su-ar"
                      dir="rtl"
                      value={settings.size_unit.ar}
                      onChange={(e) => {
                        setSettings({
                          ...settings,
                          size_unit: { ...settings.size_unit, ar: e.target.value },
                        });
                        touch();
                      }}
                    />
                  </Field>
                  <Field htmlFor="su-en" label={t('console.builder.sizeUnitEn')}>
                    <TextInput
                      id="su-en"
                      dir="ltr"
                      value={settings.size_unit.en ?? ''}
                      onChange={(e) => {
                        setSettings({
                          ...settings,
                          size_unit: { ...settings.size_unit, en: e.target.value },
                        });
                        touch();
                      }}
                    />
                  </Field>
                  <Field htmlFor="ds" label={t('console.builder.defaultSize')}>
                    <TextInput
                      id="ds"
                      type="number"
                      lang="en"
                      min={1}
                      value={settings.default_size}
                      onChange={(e) => {
                        setSettings({
                          ...settings,
                          default_size: Math.max(1, Number(e.target.value)),
                        });
                        touch();
                      }}
                    />
                  </Field>
                  <Field htmlFor="dep" label={t('console.templates.department')}>
                    <select
                      id="dep"
                      value={settings.department_id}
                      onChange={(e) => {
                        setSettings({ ...settings, department_id: e.target.value });
                        touch();
                      }}
                      className={select}
                    >
                      <option value="">—</option>
                      {(departments.data ?? []).map((d) => (
                        <option key={d.id} value={d.id}>
                          {lt(d.name as LocalizedText, locale)}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Switch
                  icon={Camera}
                  checked={settings.needs_final_photo}
                  onChange={(v) => {
                    setSettings({ ...settings, needs_final_photo: v });
                    touch();
                  }}
                  label={t('console.builder.needsFinalPhoto')}
                />
                <section className="flex flex-col gap-2 border-t border-border pt-4">
                  <h3 className="text-card-title font-bold">
                    {t('console.builder.approvalChain')}
                  </h3>
                  <p className="text-caption text-text-secondary">
                    {t('console.builder.approvalChainHint')}
                  </p>
                  <ol className="flex flex-col gap-2">
                    {settings.approval_chain.map((roleId, i) => (
                      <li key={`${roleId}-${i}`} className="flex items-center gap-2">
                        <span className="w-20 text-label font-semibold">
                          {t('approvals.level', {
                            level: i + 1,
                            total: settings.approval_chain.length,
                          })}
                        </span>
                        <select
                          aria-label={t('approvals.level', {
                            level: i + 1,
                            total: settings.approval_chain.length,
                          })}
                          value={roleId}
                          onChange={(e) => {
                            setSettings({
                              ...settings,
                              approval_chain: settings.approval_chain.map((x, j) =>
                                j === i ? e.target.value : x,
                              ),
                            });
                            touch();
                          }}
                          className={select}
                        >
                          {(roles.data ?? [])
                            .filter((r) => r.key !== 'owner')
                            .map((r) => (
                              <option key={r.id} value={r.id}>
                                {lt(r.name as LocalizedText, locale)}
                              </option>
                            ))}
                        </select>
                        {editable && (
                          <IconButton
                            size="compact"
                            icon={Trash2}
                            label={t('console.builder.removeLevel')}
                            onClick={() => {
                              setSettings({
                                ...settings,
                                approval_chain: settings.approval_chain.filter((_, j) => j !== i),
                              });
                              touch();
                            }}
                          />
                        )}
                      </li>
                    ))}
                  </ol>
                  {editable && settings.approval_chain.length < 5 && (
                    <Button
                      size="console"
                      variant="tertiary"
                      icon={Plus}
                      className="self-start"
                      onClick={() => {
                        const sup =
                          roles.data?.find((r) => r.key === 'supervisor') ?? roles.data?.[0];
                        if (sup)
                          setSettings({
                            ...settings,
                            approval_chain: [...settings.approval_chain, sup.id],
                          });
                        touch();
                      }}
                    >
                      {t('console.builder.addLevel')}
                    </Button>
                  )}
                  {settings.approval_chain.length === 0 && (
                    <p className="text-caption text-text-secondary">
                      {t('console.builder.anyApprover')}
                    </p>
                  )}
                </section>
              </div>
            )}
          </fieldset>
        </Card>

        <section
          aria-label={t('console.builder.preview')}
          className="flex flex-col items-center gap-2"
        >
          <p className="text-caption font-semibold text-text-secondary">
            {t('console.builder.preview')}
          </p>
          <div
            data-surface="field"
            className="w-full max-w-[20rem] rounded-[2.5rem] border-8 border-text bg-bg p-3 shadow-lg"
          >
            <div className="flex flex-col gap-3 rounded-[1.75rem] bg-surface p-4">
              <p className="text-caption font-bold text-text-secondary">
                {t('run.stepOf', {
                  current: Math.min(sel + 1, Math.max(steps.length, 1)),
                  total: steps.length,
                })}
              </p>
              <div className="flex gap-1">
                {steps.map((s, i) => (
                  <span
                    key={s.key}
                    className={cn(
                      'h-1.5 flex-1 rounded-full',
                      i < sel ? 'bg-status-ready' : i === sel ? 'bg-primary' : 'bg-border',
                    )}
                  />
                ))}
              </div>
              <div className="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-primary-subtle text-primary">
                {step?.media.find((m) => m.kind === 'image') ? (
                  // eslint-disable-next-line @next/next/no-img-element -- وسائط القالب من تخزين الشركة
                  <img
                    src={assetUrl(step.media.find((m) => m.kind === 'image')!.path) ?? ''}
                    alt=""
                    className="size-full object-cover"
                  />
                ) : (
                  <Camera aria-hidden size={36} strokeWidth={1.5} />
                )}
              </div>
              <p className="text-card-title font-bold">
                {step
                  ? lt((clean(step.title) ?? { ar: '' }) as LocalizedText, locale) ||
                    t('console.builder.untitled')
                  : t('console.builder.untitled')}
              </p>
              {step?.instructions.ar && (
                <p className="text-label">
                  {lt((clean(step.instructions) ?? { ar: '' }) as LocalizedText, locale)}
                </p>
              )}
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-subtle px-3 py-1.5 text-caption font-bold text-primary">
                <Volume2 aria-hidden size={14} />
                {t('run.listen')}
              </span>
              {(step?.form ?? []).map((f) => {
                const Icon = PreviewIcon[f.type];
                return (
                  <span
                    key={f.id}
                    className="inline-flex items-center gap-2 rounded-lg border border-border-input px-3 py-2 text-caption text-text-secondary"
                  >
                    <Icon aria-hidden size={14} />
                    {lt(f.label as LocalizedText, locale)}
                    {f.type === 'number' &&
                      (f.min !== undefined || f.max !== undefined) &&
                      ` (${f.min ?? '—'}–${f.max ?? '—'} ${f.unit ?? ''})`}
                  </span>
                );
              })}
              <span className="mt-2 inline-flex min-h-12 items-center justify-center rounded-xl bg-primary text-label font-semibold text-on-primary">
                {step?.needs_photo ? t('run.photoAndComplete') : t('run.done')}
              </span>
            </div>
          </div>
        </section>
      </div>

      <Dialog
        open={publishing}
        onClose={() => setPublishing(false)}
        title={t('console.builder.publishTitle', { version: nextVersion })}
        description={t('console.builder.publishBody')}
        closeLabel={t('common.close')}
        footer={
          <Button
            size="console"
            fullWidth
            icon={Send}
            loading={busy}
            disabled={note.trim().length < 3}
            onClick={async () => {
              if (!(await save())) return setPublishing(false);
              setBusy(true);
              const { error: e } = await rpc('tpl_publish', {
                p_version: version.id,
                p_note: { ar: note.trim(), en: note.trim() },
              });
              setBusy(false);
              setPublishing(false);
              if (e) return setError(e.code);
              setNote('');
              onReload();
            }}
          >
            {t('console.builder.publish', { version: nextVersion })}
          </Button>
        }
      >
        <Field htmlFor="pub-note" label={t('console.builder.changeNote')}>
          <TextArea
            id="pub-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('console.builder.changeNotePlaceholder')}
          />
        </Field>
      </Dialog>

      <SidePanel
        open={history}
        onClose={() => setHistory(false)}
        title={t('console.builder.history')}
      >
        <ol className="flex flex-col gap-3">
          {versions.map((v) => (
            <li key={v.id} className="flex flex-col gap-1 rounded-lg border border-border p-3">
              <span className="flex items-center gap-2 text-label font-bold">
                {t('console.templates.versionShort', { version: v.version })}
                <span className="text-caption font-semibold text-text-secondary">
                  {t(`console.builder.versionStatus.${v.status as 'draft'}`)}
                </span>
              </span>
              {v.note && <span className="text-body">{lt(v.note as LocalizedText, locale)}</span>}
              <span className="text-caption text-text-secondary">
                {fmt.date(v.published_at ?? v.created_at)}
              </span>
            </li>
          ))}
        </ol>
      </SidePanel>
    </>
  );
}
