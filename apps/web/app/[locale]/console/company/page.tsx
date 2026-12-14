'use client';

import {
  attendanceMethodsValid,
  DEFAULT_ATTENDANCE_METHODS,
  QR_MODES,
  type AttendanceMethods,
} from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Json, Tables } from '@tick/db-types';
import {
  Boxes,
  CalendarClock,
  CalendarRange,
  Gauge,
  ShieldCheck,
  Check,
  CircleAlert,
  ImageUp,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  Tablet,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { PlatformAccessCard } from '@/components/console/platform-access';
import { useTerm } from '@/components/console/use-term';
import { LogoMark } from '@/components/logo';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, Switch, TextInput } from '@/components/ui/forms';
import { Card, SectionTitle, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText, type ModuleKey, type TermKey } from '@/demo/types';
import { supabaseBrowser } from '@/lib/supabase/client';
import { compressImage, extensionOf } from '@/lib/image';
import { useDb } from '@/lib/use-db';

const MODULES: Array<{ key: ModuleKey; icon: LucideIcon }> = [
  { key: 'inventory', icon: Boxes },
  { key: 'readiness', icon: ShieldCheck },
  { key: 'readings', icon: Gauge },
  { key: 'attendance', icon: MapPin },
  { key: 'shifts', icon: CalendarRange },
  { key: 'chat', icon: MessageCircle },
  { key: 'assets', icon: Wrench },
  { key: 'scheduling', icon: CalendarClock },
];
type AttendanceSettings = {
  grace_minutes: number;
  max_accuracy_m: number;
  selfie: 'off' | 'optional' | 'required';
  methods: AttendanceMethods;
};
const TERM_KEYS: TermKey[] = ['task', 'warehouse', 'site'];
const REQUIREMENT_TYPES = [
  'material',
  'asset',
  'condition_photo',
  'person_qualification',
  'permit',
  'site_check',
  'predecessor',
] as const;

/** إعدادات الشركة (المستوى 1 والأساس للمستوى 2) — في قاعدة البيانات. */
export default function CompanyPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const term = useTerm();
  const { session, reload } = useSession();
  const companyId = session?.company?.id ?? null;
  const settings = session?.settings;
  const can = useDb<boolean>(companyId && `can-settings:${companyId}`, (db) =>
    db.rpc('i_can', { perm: 'settings.manage' }),
  );
  const fields = useDb<Tables<'custom_field_defs'>[]>(companyId && `fields:${companyId}`, (db) =>
    db.from('custom_field_defs').select('*').eq('company_id', companyId!).order('created_at'),
  );

  const [companyName, setCompanyName] = useState<{ ar: string; en: string } | null>(null);
  const [terms, setTerms] = useState<Record<TermKey, { ar: string; en: string }> | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [fieldName, setFieldName] = useState('');
  const [fieldEntity, setFieldEntity] = useState<'item' | 'asset' | 'person' | 'task' | 'site'>(
    'item',
  );
  const [fieldType, setFieldType] = useState<'text' | 'number' | 'date' | 'select'>('text');
  const [fieldOptions, setFieldOptions] = useState('');
  // الخيارات مفصولة بفاصلة (عربية أو لاتينية)، بلا تكرار
  const options = [
    ...new Set(
      fieldOptions
        .split(/[,،]/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
  const [uploading, setUploading] = useState(false);
  const docTypes = useDb<Tables<'document_types'>[]>(companyId && `doc-types:${companyId}`, (db) =>
    db.from('document_types').select('*').eq('company_id', companyId!).order('created_at'),
  );
  const canPeople = useDb<boolean>(companyId && `can:${companyId}`, (db) =>
    db.rpc('i_can', { perm: 'people.manage' }),
  );
  const [docTypeName, setDocTypeName] = useState({ ar: '', en: '' });
  const [uploadError, setUploadError] = useState(false);
  const [att, setAtt] = useState<AttendanceSettings | null>(null);

  if (!session || !settings || !session.company) return <Skeleton className="h-96 rounded-lg" />;
  const readOnly = !can.data;
  const currentName = companyName ?? {
    ar: (session.company.name as LocalizedText).ar,
    en: (session.company.name as LocalizedText).en ?? '',
  };
  const currentTerms =
    terms ??
    (Object.fromEntries(
      TERM_KEYS.map((k) => {
        const v = (settings.terms as Partial<Record<TermKey, LocalizedText>>)[k];
        return [k, { ar: v?.ar ?? '', en: v?.en ?? '' }];
      }),
    ) as Record<TermKey, { ar: string; en: string }>);
  const modules = settings.modules as Record<ModuleKey, boolean>;
  const savedAtt = {
    grace_minutes: 5,
    max_accuracy_m: 100,
    selfie: 'off',
    ...(settings.attendance as Partial<AttendanceSettings>),
  } as AttendanceSettings;
  savedAtt.methods = { ...DEFAULT_ATTENDANCE_METHODS, ...savedAtt.methods };
  const a = att ?? savedAtt;
  const attValid =
    a.grace_minutes >= 0 &&
    a.grace_minutes <= 60 &&
    a.max_accuracy_m >= 20 &&
    a.max_accuracy_m <= 500 &&
    attendanceMethodsValid(a.methods);
  const logoUrl = settings.logo_path
    ? supabaseBrowser().storage.from('company-assets').getPublicUrl(settings.logo_path).data
        .publicUrl
    : null;

  const flash = (key: string) => {
    setSaved(key);
    setTimeout(() => setSaved(null), 2000);
  };

  return (
    <>
      <PageHeader title={t('console.nav.company')} description={t('console.company.description')} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card as="section" aria-labelledby="brand" className="flex flex-col gap-4 p-5">
          <SectionTitle id="brand">{t('console.company.branding')}</SectionTitle>
          <div className="flex flex-wrap items-center gap-4 rounded-lg border border-dashed border-border-input p-4">
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- شعار من تخزين الشركة
              <img src={logoUrl} alt="" className="size-14 rounded-xl object-contain" />
            ) : (
              <LogoMark size={56} />
            )}
            <div className="flex flex-1 flex-col">
              <span className="text-card-title font-bold">
                {lt(session.company.name as LocalizedText, locale)}
              </span>
              <span className="text-caption text-text-secondary">
                {t('console.company.brandingHint')}
              </span>
            </div>
            {!readOnly && (
              <label className="inline-flex min-h-touch-console cursor-pointer items-center gap-2 rounded-lg border border-border-input bg-surface px-4 text-label font-semibold hover:bg-bg">
                <ImageUp aria-hidden size={20} />
                {uploading ? t('console.company.uploading') : t('console.company.uploadLogo')}
                <input
                  type="file"
                  accept="image/png,image/svg+xml,image/webp,image/jpeg"
                  className="sr-only"
                  onChange={async (e) => {
                    const picked = e.target.files?.[0];
                    if (!picked) return;
                    setUploading(true);
                    setUploadError(false);
                    const file = await compressImage(picked, 'logo');
                    const ext =
                      file === picked
                        ? (picked.name.split('.').pop()?.toLowerCase() ?? 'png')
                        : extensionOf(file);
                    const path = `${session.company!.id}/logo-${file.size}.${ext}`;
                    const db = supabaseBrowser();
                    const up = await db.storage
                      .from('company-assets')
                      .upload(path, file, { upsert: true, contentType: file.type });
                    const saved = up.error
                      ? null
                      : await db
                          .from('company_settings')
                          .update({ logo_path: path, updated_at: new Date().toISOString() })
                          .eq('company_id', session.company!.id);
                    if (!saved || saved.error) setUploadError(true);
                    else await reload();
                    e.target.value = '';
                    setUploading(false);
                  }}
                />
              </label>
            )}
          </div>
          {uploadError && (
            <p
              role="alert"
              className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
            >
              <CircleAlert aria-hidden size={18} />
              {t('console.company.uploadError')}
            </p>
          )}
          <form
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await supabaseBrowser()
                .from('companies')
                .update({ name: currentName })
                .eq('id', session.company!.id);
              if (!error) {
                await reload();
                flash('name');
              }
            }}
          >
            <Field htmlFor="co-ar" label={t('console.company.nameAr')}>
              <TextInput
                id="co-ar"
                dir="rtl"
                disabled={readOnly}
                value={currentName.ar}
                onChange={(e) => setCompanyName({ ...currentName, ar: e.target.value })}
              />
            </Field>
            <Field htmlFor="co-en" label={t('console.company.nameEn')}>
              <TextInput
                id="co-en"
                dir="ltr"
                disabled={readOnly}
                value={currentName.en}
                onChange={(e) => setCompanyName({ ...currentName, en: e.target.value })}
              />
            </Field>
            {!readOnly && (
              <Button
                type="submit"
                size="console"
                icon={saved === 'name' ? Check : undefined}
                disabled={!currentName.ar.trim()}
              >
                {saved === 'name' ? t('console.common.saved') : t('console.common.save')}
              </Button>
            )}
          </form>
        </Card>

        <PlatformAccessCard />

        <Card as="section" aria-labelledby="modules" className="flex flex-col gap-2 p-5">
          <SectionTitle id="modules">{t('console.company.modules')}</SectionTitle>
          <p className="text-label text-text-secondary">{t('console.company.modulesHint')}</p>
          {MODULES.map(({ key, icon }) => (
            <Switch
              key={key}
              icon={icon}
              checked={modules[key] !== false}
              onChange={async (v) => {
                if (readOnly) return;
                await supabaseBrowser()
                  .from('company_settings')
                  .update({
                    modules: { ...modules, [key]: v },
                    updated_at: new Date().toISOString(),
                  })
                  .eq('company_id', session.company!.id);
                await reload();
              }}
              label={t(`console.company.moduleNames.${key}`)}
            />
          ))}
        </Card>

        {modules.attendance !== false && (
          <Card as="section" aria-labelledby="att-settings" className="flex flex-col gap-4 p-5">
            <SectionTitle id="att-settings">{t('console.company.attendance.title')}</SectionTitle>
            <p className="text-label text-text-secondary">{t('console.company.attendance.hint')}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field
                htmlFor="att-grace"
                label={t('console.company.attendance.grace')}
                hint={t('console.company.attendance.graceHint')}
              >
                <TextInput
                  id="att-grace"
                  type="number"
                  lang="en"
                  min={0}
                  max={60}
                  disabled={readOnly}
                  value={a.grace_minutes}
                  onChange={(e) => setAtt({ ...a, grace_minutes: Number(e.target.value) })}
                />
              </Field>
              <Field
                htmlFor="att-acc"
                label={t('console.company.attendance.accuracy')}
                hint={t('console.company.attendance.accuracyHint')}
              >
                <TextInput
                  id="att-acc"
                  type="number"
                  lang="en"
                  min={20}
                  max={500}
                  step={10}
                  disabled={readOnly}
                  value={a.max_accuracy_m}
                  onChange={(e) => setAtt({ ...a, max_accuracy_m: Number(e.target.value) })}
                />
              </Field>
            </div>
            <fieldset className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <legend className="px-1 text-label font-semibold">
                {t('console.company.attendance.methods')}
              </legend>
              <p className="text-caption text-text-secondary">
                {t('console.company.attendance.methodsHint')}
              </p>
              <Switch
                checked={a.methods.location}
                disabled={readOnly}
                icon={MapPin}
                onChange={(v) => setAtt({ ...a, methods: { ...a.methods, location: v } })}
                label={t('console.company.attendance.methodLocation')}
              />
              <div className="flex flex-col gap-2">
                <span className="flex items-center gap-2 text-label font-semibold">
                  <QrCode aria-hidden size={18} /> {t('console.company.attendance.methodQr')}
                </span>
                <ChipGroup
                  label={t('console.company.attendance.methodQr')}
                  value={[a.methods.qr]}
                  onChange={(v) =>
                    !readOnly && v[0] && setAtt({ ...a, methods: { ...a.methods, qr: v[0] } })
                  }
                  options={QR_MODES.map((k) => ({
                    value: k,
                    label: t(`console.company.attendance.qrModes.${k}`),
                  }))}
                />
              </div>
              <Switch
                checked={a.methods.kiosk}
                disabled={readOnly}
                icon={Tablet}
                onChange={(v) => setAtt({ ...a, methods: { ...a.methods, kiosk: v } })}
                label={t('console.company.attendance.methodKiosk')}
              />
              {!attendanceMethodsValid(a.methods) && (
                <p role="alert" className="text-label text-status-blocked">
                  {t('console.company.attendance.methodsInvalid')}
                </p>
              )}
            </fieldset>
            <div className="flex flex-col gap-2">
              <span className="text-label font-semibold">
                {t('console.company.attendance.selfie')}
              </span>
              <ChipGroup
                label={t('console.company.attendance.selfie')}
                value={[a.selfie]}
                onChange={(v) => !readOnly && setAtt({ ...a, selfie: v[0]! })}
                options={(['off', 'optional', 'required'] as const).map((k) => ({
                  value: k,
                  label: t(`console.company.attendance.selfieModes.${k}`),
                }))}
              />
            </div>
            {!attValid && (
              <p className="text-label text-status-blocked">
                {t('console.company.attendance.invalid')}
              </p>
            )}
            {!readOnly && (
              <Button
                size="console"
                className="self-start"
                icon={saved === 'attendance' ? Check : undefined}
                disabled={!attValid || !att}
                onClick={async () => {
                  const { error } = await supabaseBrowser()
                    .from('company_settings')
                    .update({
                      attendance: a as unknown as NonNullable<Json>,
                      updated_at: new Date().toISOString(),
                    })
                    .eq('company_id', session.company!.id);
                  if (!error) {
                    await reload();
                    setAtt(null);
                    flash('attendance');
                  }
                }}
              >
                {saved === 'attendance' ? t('console.common.saved') : t('console.common.save')}
              </Button>
            )}
          </Card>
        )}

        <Card as="section" aria-labelledby="terms" className="flex flex-col gap-4 p-5">
          <SectionTitle id="terms">{t('console.company.terminology')}</SectionTitle>
          <p className="text-label text-text-secondary">{t('console.company.terminologyHint')}</p>
          {TERM_KEYS.map((k) => (
            <fieldset key={k} className="grid grid-cols-[8rem_1fr_1fr] items-end gap-2">
              <legend className="sr-only">{t(`console.terms.${k}.singular`)}</legend>
              <span className="pb-3 text-label font-semibold text-text-secondary">
                {t(`console.terms.${k}.singular`)}
              </span>
              <Field htmlFor={`term-${k}-ar`} label={t('console.company.arabic')}>
                <TextInput
                  id={`term-${k}-ar`}
                  dir="rtl"
                  disabled={readOnly}
                  value={currentTerms[k].ar}
                  placeholder={t(`console.terms.${k}.singular`)}
                  onChange={(e) =>
                    setTerms({ ...currentTerms, [k]: { ...currentTerms[k], ar: e.target.value } })
                  }
                />
              </Field>
              <Field htmlFor={`term-${k}-en`} label={t('console.company.english')}>
                <TextInput
                  id={`term-${k}-en`}
                  dir="ltr"
                  disabled={readOnly}
                  value={currentTerms[k].en}
                  onChange={(e) =>
                    setTerms({ ...currentTerms, [k]: { ...currentTerms[k], en: e.target.value } })
                  }
                />
              </Field>
            </fieldset>
          ))}
          {!readOnly && (
            <Button
              size="console"
              className="self-start"
              icon={saved === 'terms' ? Check : undefined}
              onClick={async () => {
                const next = Object.fromEntries(
                  TERM_KEYS.filter((k) => currentTerms[k].ar.trim()).map((k) => [
                    k,
                    currentTerms[k],
                  ]),
                );
                const { error } = await supabaseBrowser()
                  .from('company_settings')
                  .update({ terms: next, updated_at: new Date().toISOString() })
                  .eq('company_id', session.company!.id);
                if (!error) {
                  await reload();
                  flash('terms');
                }
              }}
            >
              {saved === 'terms' ? t('console.common.saved') : t('console.common.save')}
            </Button>
          )}
          <p className="text-caption text-text-secondary">
            {t('console.company.terminologyPreview', {
              task: term('task'),
              warehouse: term('warehouse'),
            })}
          </p>
        </Card>

        <Card as="section" aria-labelledby="fields" className="flex flex-col gap-3 p-5">
          <SectionTitle id="fields">{t('console.company.customFields')}</SectionTitle>
          <ul className="divide-y divide-border">
            {fields.data?.length === 0 && (
              <li className="py-2 text-label text-text-secondary">
                {t('console.company.noFields')}
              </li>
            )}
            {fields.data?.map((f) => (
              <li key={f.id} className="flex items-center gap-3 py-2 text-label">
                <span className="flex-1 font-semibold">{lt(f.label as LocalizedText, locale)}</span>
                <span className="rounded bg-bg px-2 py-0.5 text-caption">
                  {t(`console.company.entities.${f.entity as 'item'}`)}
                </span>
                <span className="text-caption text-text-secondary">
                  {t(`console.company.fieldTypes.${f.type as 'text'}`)}
                </span>
              </li>
            ))}
          </ul>
          {!readOnly && (
            <form
              className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const label = fieldName.trim();
                if (!label || (fieldType === 'select' && options.length === 0)) return;
                const { error } = await supabaseBrowser()
                  .from('custom_field_defs')
                  .insert({
                    company_id: session.company!.id,
                    entity: fieldEntity,
                    key: `f_${(fields.data?.length ?? 0) + 1}_${fieldType}`,
                    label: { ar: label, en: label },
                    type: fieldType,
                    options: fieldType === 'select' ? options : [],
                    reportable: fieldType !== 'text',
                  });
                if (!error) {
                  setFieldName('');
                  setFieldOptions('');
                  fields.reload();
                }
              }}
            >
              <Field htmlFor="cf-name" label={t('console.company.fieldName')}>
                <TextInput
                  id="cf-name"
                  value={fieldName}
                  onChange={(e) => setFieldName(e.target.value)}
                  className="w-48"
                />
              </Field>
              <label className="sr-only" htmlFor="cf-entity">
                {t('console.company.fieldEntity')}
              </label>
              <select
                id="cf-entity"
                value={fieldEntity}
                onChange={(e) => setFieldEntity(e.target.value as typeof fieldEntity)}
                className="min-h-touch-console rounded-lg border border-border-input bg-surface px-2 text-label"
              >
                {(['item', 'asset', 'person', 'task', 'site'] as const).map((x) => (
                  <option key={x} value={x}>
                    {t(`console.company.entities.${x}`)}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="cf-type">
                {t('console.company.fieldType')}
              </label>
              <select
                id="cf-type"
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value as typeof fieldType)}
                className="min-h-touch-console rounded-lg border border-border-input bg-surface px-2 text-label"
              >
                {(['text', 'number', 'date', 'select'] as const).map((x) => (
                  <option key={x} value={x}>
                    {t(`console.company.fieldTypes.${x}`)}
                  </option>
                ))}
              </select>
              {fieldType === 'select' && (
                <Field
                  htmlFor="cf-options"
                  label={t('console.company.fieldOptions')}
                  hint={t('console.company.fieldOptionsHint')}
                >
                  <TextInput
                    id="cf-options"
                    value={fieldOptions}
                    onChange={(e) => setFieldOptions(e.target.value)}
                    className="w-64"
                  />
                </Field>
              )}
              <Button
                type="submit"
                size="console"
                variant="tertiary"
                icon={Plus}
                disabled={!fieldName.trim() || (fieldType === 'select' && options.length === 0)}
              >
                {t('console.company.addField')}
              </Button>
            </form>
          )}
        </Card>

        <Card as="section" aria-labelledby="doctypes" className="flex flex-col gap-3 p-5">
          <SectionTitle id="doctypes">{t('console.company.documentTypes')}</SectionTitle>
          <p className="text-label text-text-secondary">{t('console.company.documentTypesHint')}</p>
          <ul className="flex flex-wrap gap-2">
            {docTypes.data?.length === 0 && <li className="text-label text-text-secondary">—</li>}
            {docTypes.data?.map((d) => (
              <li
                key={d.id}
                className="rounded-full border border-border px-3 py-1 text-label font-semibold"
              >
                {lt(d.name as LocalizedText, locale)}
              </li>
            ))}
          </ul>
          {canPeople.data && (
            <form
              className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const ar = docTypeName.ar.trim();
                if (!ar) return;
                const { error } = await supabaseBrowser()
                  .from('document_types')
                  .insert({
                    company_id: session.company!.id,
                    name: { ar, en: docTypeName.en.trim() || ar },
                  });
                if (!error) {
                  setDocTypeName({ ar: '', en: '' });
                  docTypes.reload();
                }
              }}
            >
              <Field htmlFor="dt-ar" label={t('console.company.nameAr')}>
                <TextInput
                  id="dt-ar"
                  dir="rtl"
                  value={docTypeName.ar}
                  onChange={(e) => setDocTypeName({ ...docTypeName, ar: e.target.value })}
                  placeholder={t('console.company.docTypeExample')}
                />
              </Field>
              <Field htmlFor="dt-en" label={t('console.company.nameEn')}>
                <TextInput
                  id="dt-en"
                  dir="ltr"
                  value={docTypeName.en}
                  onChange={(e) => setDocTypeName({ ...docTypeName, en: e.target.value })}
                />
              </Field>
              <Button
                type="submit"
                size="console"
                variant="tertiary"
                icon={Plus}
                disabled={!docTypeName.ar.trim()}
              >
                {t('console.company.addDocType')}
              </Button>
            </form>
          )}
        </Card>

        <Card
          as="section"
          aria-labelledby="reqtypes"
          className="flex flex-col gap-3 p-5 lg:col-span-2"
        >
          <SectionTitle id="reqtypes">{t('console.company.requirementTypes')}</SectionTitle>
          <p className="text-label text-text-secondary">
            {t('console.company.requirementTypesHint')}
          </p>
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
            {REQUIREMENT_TYPES.map((r) => (
              <li
                key={r}
                className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-label"
              >
                <span className="font-semibold">{t(`console.company.reqTypes.${r}`)}</span>
                <span className="text-caption text-text-tertiary">
                  {t('console.company.builtIn')}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
