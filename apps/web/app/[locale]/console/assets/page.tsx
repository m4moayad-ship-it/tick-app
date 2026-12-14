'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import {
  CalendarCheck,
  CircleAlert,
  CircleCheck,
  Plus,
  Printer,
  QrCode,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable } from '@/components/console/data-table';
import { SidePanel } from '@/components/console/side-panel';
import { ASSET_ICON } from '@/components/field/task-bits';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, Switch, TextInput } from '@/components/ui/forms';
import { Skeleton, Thumb } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { riyadhDay } from '@/lib/inventory';
import { supabaseBrowser } from '@/lib/supabase/client';
import { rpc, type TaskError } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Asset = Tables<'assets'>;
const KINDS = [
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
const REASONS = ['broken', 'service', 'cleaning', 'other'] as const;
const iconOf = (kind: string): LucideIcon =>
  (ASSET_ICON as Record<string, LucideIcon>)[kind] ?? Wrench;

/** المعدات والأصول (البرومبت §10.8.6) من القاعدة: إخراج من الخدمة بسبب يُفشل الجاهزية فوراً، المعايرة، وملصق QR. */
export default function AssetsPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const today = riyadhDay(now);
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const assets = useDb<Asset[]>(co && `assets:${co}`, (db) =>
    db.from('assets').select('*').eq('company_id', co!).order('code'),
  );
  const sites = useDb<Tables<'sites'>[]>(co && `sites:${co}`, (db) =>
    db.from('sites').select('*').eq('company_id', co!).order('created_at'),
  );
  const canManage = useDb<boolean>(co && `can-inv-manage:${co}`, (db) =>
    db.rpc('i_can', { perm: 'inventory.manage' }),
  );
  const [breaking, setBreaking] = useState<Asset | null>(null);
  const [reason, setReason] = useState<string[]>([]);
  const [other, setOther] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const siteName = (id: string) =>
    lt((sites.data?.find((s) => s.id === id)?.name ?? { ar: '—' }) as LocalizedText, locale);
  const report = async (
    asset: string,
    kind: 'fault' | 'fixed' | 'calibrated',
    note?: string,
    due?: string,
  ) => {
    setError(null);
    const { error: e } = await rpc('asset_report', {
      p_asset: asset,
      p_kind: kind,
      p_note: note ?? null,
      p_calibration_due: due ?? null,
    });
    if (e) return (setError(e.code), false);
    assets.reload();
    return true;
  };

  if (!assets.data || !sites.data) return <Skeleton className="h-96 rounded-lg" />;
  const open = assets.data.find((a) => a.id === openId) ?? null;

  return (
    <>
      <PageHeader
        title={t('console.nav.assets')}
        description={t('console.assets.description')}
        actions={
          canManage.data && (
            <Button size="console" icon={Plus} onClick={() => setAdding(true)}>
              {t('console.assets.add')}
            </Button>
          )
        }
      />
      <DataTable
        rows={assets.data.filter((a) => a.active)}
        getId={(a) => a.id}
        storageKey="assets"
        exportName="assets"
        activeId={openId ?? undefined}
        onOpen={(a) => setOpenId(a.id)}
        empty={t('console.assets.empty')}
        columns={[
          {
            id: 'name',
            header: t('console.assets.name'),
            sort: (a) => lt(a.name as LocalizedText, locale),
            csv: (a) => lt(a.name as LocalizedText, locale),
            cell: (a) => (
              <span className="flex items-center gap-3">
                <Thumb icon={iconOf(a.kind)} size={36} />
                <span className="flex flex-col">
                  <span className="font-semibold">{lt(a.name as LocalizedText, locale)}</span>
                  <span className="inline-flex items-center gap-1 text-caption text-text-secondary">
                    <QrCode aria-hidden size={14} />
                    <bdi dir="ltr">{a.code}</bdi>
                  </span>
                </span>
              </span>
            ),
          },
          {
            id: 'condition',
            header: t('console.tasks.status'),
            sort: (a) => a.condition,
            csv: (a) => t(`console.assets.conditions.${a.condition as 'ok'}`),
            cell: (a) => (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption font-semibold',
                  a.condition === 'ok'
                    ? 'bg-badge-ready-bg text-badge-ready-fg'
                    : 'bg-badge-blocked-bg text-badge-blocked-fg',
                )}
              >
                {a.condition === 'ok' ? (
                  <CircleCheck aria-hidden size={14} />
                ) : (
                  <CircleAlert aria-hidden size={14} />
                )}
                {t(`console.assets.conditions.${a.condition as 'ok'}`)}
                {a.broken_note && ` · ${a.broken_note}`}
              </span>
            ),
          },
          {
            id: 'calibration',
            header: t('console.assets.calibration'),
            sort: (a) => a.calibration_due ?? '9999',
            csv: (a) => a.calibration_due ?? '',
            cell: (a) =>
              a.calibration_due ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5',
                    a.calibration_due < today && 'font-semibold text-status-blocked',
                  )}
                >
                  {a.calibration_due < today && <CircleAlert aria-hidden size={14} />}
                  {fmt.date(`${a.calibration_due}T12:00:00Z`)}
                </span>
              ) : (
                '—'
              ),
          },
          {
            id: 'site',
            header: t('console.panel.site'),
            sort: (a) => siteName(a.site_id),
            csv: (a) => siteName(a.site_id),
            cell: (a) => siteName(a.site_id),
          },
          {
            id: 'toggle',
            header: t('console.assets.inService'),
            cell: (a) => (
              <span onClick={(e) => e.stopPropagation()}>
                <Switch
                  checked={a.condition !== 'broken'}
                  onChange={(on) => (on ? void report(a.id, 'fixed') : setBreaking(a))}
                  label={<span className="sr-only">{t('console.assets.inService')}</span>}
                />
              </span>
            ),
          },
        ]}
      />

      <Dialog
        open={breaking !== null}
        onClose={() => setBreaking(null)}
        title={t('console.assets.markBroken', {
          name: breaking ? lt(breaking.name as LocalizedText, locale) : '',
        })}
        description={t('console.assets.markBrokenBody')}
        closeLabel={t('common.close')}
        footer={
          <Button
            size="console"
            variant="danger"
            fullWidth
            disabled={!reason.length || (reason[0] === 'other' && !other.trim())}
            onClick={async () => {
              const text =
                reason[0] === 'other'
                  ? other.trim()
                  : t(`console.assets.reasons.${reason[0] as 'broken'}`);
              if (breaking && (await report(breaking.id, 'fault', text))) {
                setBreaking(null);
                setReason([]);
                setOther('');
              }
            }}
          >
            {t('console.assets.confirmBroken')}
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          <ChipGroup
            label={t('override.reason')}
            value={reason}
            onChange={setReason}
            options={REASONS.map((r) => ({ value: r, label: t(`console.assets.reasons.${r}`) }))}
          />
          {reason[0] === 'other' && (
            <Field htmlFor="other" label={t('override.note')}>
              <TextInput id="other" value={other} onChange={(e) => setOther(e.target.value)} />
            </Field>
          )}
          {error && (
            <p role="alert" className="text-label font-semibold text-status-blocked">
              {t(`run.errors.${error}`)}
            </p>
          )}
        </div>
      </Dialog>

      {open && (
        <AssetPanel
          asset={open}
          siteName={siteName(open.site_id)}
          canManage={Boolean(canManage.data)}
          onClose={() => setOpenId(null)}
          onCalibrate={(due) => report(open.id, 'calibrated', undefined, due)}
        />
      )}
      {adding && session?.company && (
        <AddAssetDialog
          companyId={session.company.id}
          sites={sites.data}
          onClose={(changed) => {
            setAdding(false);
            if (changed) assets.reload();
          }}
        />
      )}
    </>
  );
}

function AssetPanel({
  asset,
  siteName,
  canManage,
  onClose,
  onCalibrate,
}: {
  asset: Asset;
  siteName: string;
  canManage: boolean;
  onClose: () => void;
  onCalibrate: (due: string) => Promise<boolean>;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const reports = useDb<Tables<'asset_reports'>[]>(
    `asset-reports:${asset.id}:${asset.condition}:${asset.calibration_due}`,
    (db) =>
      db
        .from('asset_reports')
        .select('*')
        .eq('asset_id', asset.id)
        .order('id', { ascending: false })
        .limit(30),
  );
  const [svg, setSvg] = useState<string | null>(null);
  const [due, setDue] = useState('');
  const url =
    typeof window !== 'undefined'
      ? `${window.location.origin}/${locale}/m/assets/${asset.code}`
      : '';
  useEffect(() => {
    if (!url) return;
    void QRCode.toString(url, { type: 'svg', margin: 4, errorCorrectionLevel: 'M' }).then(setSvg);
  }, [url]);

  return (
    <SidePanel
      open
      onClose={onClose}
      title={lt(asset.name as LocalizedText, locale)}
      subtitle={
        <span className="text-label text-text-secondary">
          <bdi dir="ltr">{asset.code}</bdi> · {siteName}
        </span>
      }
    >
      <div className="flex flex-col gap-6">
        <section
          className="flex flex-col items-center gap-2 print:break-inside-avoid"
          aria-labelledby="qr-label"
        >
          <h3 id="qr-label" className="self-start text-label font-bold">
            {t('console.assets.qrLabel')}
          </h3>
          {svg && (
            <div
              role="img"
              aria-label={t('console.assets.qrA11y', { code: asset.code })}
              className="w-48 overflow-hidden rounded-xl [&_svg]:h-auto [&_svg]:w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          )}
          <p className="text-caption text-text-secondary">{t('console.assets.qrHint')}</p>
          <Button size="console" variant="secondary" icon={Printer} onClick={() => window.print()}>
            {t('console.assets.print')}
          </Button>
        </section>
        {canManage && (
          <section className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="text-label font-bold">{t('console.assets.calibration')}</h3>
            <div className="flex flex-wrap items-end gap-2">
              <Field htmlFor="cal" label={t('console.assets.newCalibration')}>
                <TextInput
                  id="cal"
                  type="date"
                  lang="en"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </Field>
              <Button
                size="console"
                icon={CalendarCheck}
                disabled={!due}
                onClick={async () => {
                  if (await onCalibrate(due)) setDue('');
                }}
              >
                {t('console.assets.saveCalibration')}
              </Button>
            </div>
          </section>
        )}
        <section className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="text-label font-bold">{t('console.assets.history')}</h3>
          {reports.data?.length === 0 && (
            <p className="text-label text-text-secondary">{t('console.assets.noHistory')}</p>
          )}
          <ul className="flex flex-col gap-2">
            {reports.data?.map((r) => (
              <li key={r.id} className="flex flex-col rounded-lg border border-border p-3">
                <span className="text-label font-semibold">
                  {t(`console.assets.reportKinds.${r.kind as 'fault'}`)}
                </span>
                {r.note && <span className="text-label">{r.note}</span>}
                <span className="text-caption text-text-secondary">
                  {fmt.date(r.at)} {fmt.time(r.at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </SidePanel>
  );
}

function AddAssetDialog({
  companyId,
  sites,
  onClose,
}: {
  companyId: string;
  sites: Tables<'sites'>[];
  onClose: (changed: boolean) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [form, setForm] = useState({
    code: '',
    ar: '',
    en: '',
    kind: 'tool',
    site: sites[0]?.id ?? '',
    calibration: '',
  });
  const [failed, setFailed] = useState(false);
  const select = 'min-h-touch-console w-full rounded-lg border border-border-input bg-surface px-3';
  const validCode = /^[A-Za-z0-9-]{2,30}$/.test(form.code);
  return (
    <Dialog
      open
      onClose={() => onClose(false)}
      title={t('console.assets.add')}
      closeLabel={t('common.close')}
      footer={
        <div className="flex w-full flex-col gap-2">
          {failed && (
            <p role="alert" className="text-label font-semibold text-status-blocked">
              {t('console.assets.addFailed')}
            </p>
          )}
          <Button
            size="console"
            fullWidth
            icon={Plus}
            disabled={!validCode || form.ar.trim().length < 2 || !form.site}
            onClick={async () => {
              const { error } = await supabaseBrowser()
                .from('assets')
                .insert({
                  company_id: companyId,
                  site_id: form.site,
                  code: form.code.trim().toUpperCase(),
                  name: { ar: form.ar.trim(), en: form.en.trim() || form.ar.trim() },
                  kind: form.kind,
                  calibration_due: form.calibration || null,
                });
              if (error) return setFailed(true);
              onClose(true);
            }}
          >
            {t('console.assets.add')}
          </Button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          htmlFor="as-code"
          label={t('console.assets.code')}
          hint={t('console.assets.codeHint')}
        >
          <TextInput
            id="as-code"
            dir="ltr"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
          />
        </Field>
        <Field htmlFor="as-kind" label={t('console.assets.kind')}>
          <select
            id="as-kind"
            value={form.kind}
            onChange={(e) => setForm({ ...form, kind: e.target.value })}
            className={select}
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`assetKinds.${k}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field htmlFor="as-ar" label={t('console.company.nameAr')}>
          <TextInput
            id="as-ar"
            dir="rtl"
            value={form.ar}
            onChange={(e) => setForm({ ...form, ar: e.target.value })}
          />
        </Field>
        <Field htmlFor="as-en" label={t('console.company.nameEn')}>
          <TextInput
            id="as-en"
            dir="ltr"
            value={form.en}
            onChange={(e) => setForm({ ...form, en: e.target.value })}
          />
        </Field>
        <Field htmlFor="as-site" label={t('console.panel.site')}>
          <select
            id="as-site"
            value={form.site}
            onChange={(e) => setForm({ ...form, site: e.target.value })}
            className={select}
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {lt(s.name as LocalizedText, locale)}
              </option>
            ))}
          </select>
        </Field>
        <Field htmlFor="as-cal" label={t('console.assets.calibration')}>
          <TextInput
            id="as-cal"
            type="date"
            lang="en"
            value={form.calibration}
            onChange={(e) => setForm({ ...form, calibration: e.target.value })}
          />
        </Field>
      </div>
    </Dialog>
  );
}
