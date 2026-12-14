'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Link2, RotateCw, ShieldAlert, ShieldCheck, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable } from '@/components/console/data-table';
import { SidePanel } from '@/components/console/side-panel';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Avatar, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useFmt } from '@/lib/format';
import { useDb } from '@/lib/use-db';

type Entry = Tables<'audit_log'>;
type Change = { field: string; from: unknown; to: unknown };

const ENTITIES = [
  'companies',
  'join_requests',
  'company_access_grants',
  'company_settings',
  'sites',
  'departments',
  'roles',
  'role_permissions',
  'memberships',
  'person_documents',
  'custom_field_defs',
  'invites',
  'devices',
] as const;
const ACTIONS = ['insert', 'update', 'delete', 'sign_in', 'override', 'custom', 'team'] as const;
const HIDDEN_FIELDS = new Set(['id', 'company_id', 'created_at', 'updated_at']);

/** الفروقات: التعديل يحفظ {حقل: {from, to}}، والإضافة والحذف يحفظان الصف كاملاً. */
function changesOf(e: Entry): Change[] {
  const diff = e.diff as Record<string, unknown> | null;
  if (!diff) return [];
  return Object.entries(diff)
    .filter(([k]) => !HIDDEN_FIELDS.has(k))
    .map(([field, v]) => {
      if (e.action === 'update') {
        const c = v as { from: unknown; to: unknown };
        return { field, from: c.from, to: c.to };
      }
      return e.action === 'delete' ? { field, from: v, to: null } : { field, from: null, to: v };
    });
}

/** سجل التدقيق (البرومبت §10.8.11) من قاعدة البيانات: للقراءة فقط، مع فحص سلسلة البصمات. */
export default function AuditPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const { session } = useSession();
  const companyId = session?.company?.id ?? null;
  const log = useDb<Entry[]>(companyId && `audit:${companyId}`, (db) =>
    db
      .from('audit_log')
      .select('*')
      .eq('company_id', companyId!)
      .order('id', { ascending: false })
      .limit(500),
  );
  const chain = useDb<number | null>(companyId && `audit-chain:${companyId}`, (db) =>
    db.rpc('audit_chain_break'),
  );
  const actorIds = [
    ...new Set((log.data ?? []).map((e) => e.actor_id).filter((x): x is string => Boolean(x))),
  ];
  const people = useDb<Pick<Tables<'profiles'>, 'id' | 'full_name'>[]>(
    log.data && `audit-people:${actorIds.join(',')}`,
    (db) => db.from('profiles').select('id, full_name').in('id', actorIds),
  );
  const [open, setOpen] = useState<Entry | null>(null);

  // مسؤول المنصة ليس زميلاً فلا يظهر اسمه؛ يُعرف من سطور دخوله في نفس السجل
  const platformIds = new Set(
    (log.data ?? []).filter((e) => e.action === 'platform_access').map((e) => e.actor_id),
  );
  const actor = (id: string | null) => {
    if (id === null) return t('console.audit.system');
    const name = people.data?.find((p) => p.id === id)?.full_name as LocalizedText | undefined;
    if (name) return lt(name, locale);
    return platformIds.has(id) ? t('console.audit.platformAdmin') : t('console.audit.formerMember');
  };
  const entity = (e: Entry) =>
    (ENTITIES as readonly string[]).includes(e.entity)
      ? t(`console.audit.entities.${e.entity as (typeof ENTITIES)[number]}`)
      : e.entity;
  const action = (e: Entry) =>
    e.summary
      ? lt(e.summary as LocalizedText, locale)
      : (ACTIONS as readonly string[]).includes(e.action)
        ? t(`console.audit.actions.${e.action as (typeof ACTIONS)[number]}`)
        : e.action;
  const show = (v: unknown): string => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'object' && v !== null && 'ar' in v) return lt(v as LocalizedText, locale);
    if (typeof v === 'boolean') return v ? t('console.audit.yes') : t('console.audit.no');
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  };

  if (log.error)
    return (
      <InlineAlert
        tone="danger"
        icon={TriangleAlert}
        title={t('console.audit.loadError')}
        action={
          <Button size="console" variant="secondary" icon={RotateCw} onClick={log.reload}>
            {t('common.retry')}
          </Button>
        }
      />
    );
  if (!log.data) return <Skeleton className="h-96 rounded-lg" />;
  const broken = chain.data !== null && chain.data !== undefined && !chain.loading;
  const openChanges = open ? changesOf(open) : [];

  return (
    <>
      <PageHeader title={t('console.nav.audit')} description={t('console.audit.description')} />
      {broken ? (
        <InlineAlert
          tone="danger"
          icon={ShieldAlert}
          title={t('console.audit.chainBroken', { id: chain.data! })}
        />
      ) : (
        <InlineAlert tone="info" icon={ShieldCheck} title={t('console.audit.immutable')}>
          <span className="inline-flex items-center gap-1.5">
            <Link2 aria-hidden size={16} />
            {chain.loading ? t('console.audit.chainChecking') : t('console.audit.chainOk')}
          </span>
        </InlineAlert>
      )}
      <DataTable
        rows={log.data}
        getId={(a) => String(a.id)}
        storageKey="audit"
        exportName="audit"
        activeId={open ? String(open.id) : undefined}
        onOpen={setOpen}
        columns={[
          {
            id: 'at',
            header: t('console.audit.when'),
            numeric: true,
            sort: (a) => a.at,
            csv: (a) => a.at,
            cell: (a) => `${fmt.date(a.at)} ${fmt.time(a.at)}`,
          },
          {
            id: 'actor',
            header: t('console.audit.who'),
            sort: (a) => actor(a.actor_id),
            csv: (a) => actor(a.actor_id),
            cell: (a) => (
              <span className="inline-flex items-center gap-2">
                <Avatar name={actor(a.actor_id)} size={24} />
                {actor(a.actor_id)}
              </span>
            ),
          },
          {
            id: 'action',
            header: t('console.audit.what'),
            csv: (a) => action(a),
            cell: (a) => <span className="font-semibold">{action(a)}</span>,
          },
          {
            id: 'entity',
            header: t('console.audit.on'),
            sort: (a) => entity(a),
            csv: (a) => entity(a),
            cell: (a) => entity(a),
          },
          {
            id: 'diff',
            header: t('console.audit.changes'),
            cell: (a) => {
              const n = changesOf(a).length;
              return n ? t('console.audit.changeCount', { count: n }) : '—';
            },
          },
        ]}
      />
      <SidePanel
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? action(open) : ''}
        subtitle={
          open && (
            <span className="text-label text-text-secondary">
              {actor(open.actor_id)} · {fmt.date(open.at)} {fmt.time(open.at)}
            </span>
          )
        }
      >
        {open && (
          <div className="flex flex-col gap-4">
            <p className="text-body">{entity(open)}</p>
            {openChanges.length ? (
              <table className="w-full text-label">
                <thead>
                  <tr className="border-b border-border text-caption text-text-secondary">
                    <th className="p-2 text-start">{t('console.audit.field')}</th>
                    <th className="p-2 text-start">{t('console.audit.before')}</th>
                    <th className="p-2 text-start">{t('console.audit.after')}</th>
                  </tr>
                </thead>
                <tbody>
                  {openChanges.map((c) => (
                    <tr key={c.field} className="border-b border-border align-top">
                      <td className="p-2 font-mono text-caption font-semibold" dir="ltr">
                        {c.field}
                      </td>
                      <td className="break-all p-2 text-status-blocked line-through decoration-1">
                        {show(c.from)}
                      </td>
                      <td className="break-all p-2 font-semibold text-status-ready">
                        {show(c.to)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-label text-text-secondary">{t('console.audit.noDiff')}</p>
            )}
            <p className="break-all font-mono text-caption text-text-tertiary" dir="ltr">
              #{open.id} · {open.hash.slice(0, 16)}…
            </p>
          </div>
        )}
      </SidePanel>
    </>
  );
}
