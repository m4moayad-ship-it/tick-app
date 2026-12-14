'use client';

import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { memberState } from '@tick/domain';
import {
  CircleAlert,
  CircleCheck,
  FileBadge,
  FileSpreadsheet,
  Plus,
  QrCode,
  RotateCw,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable } from '@/components/console/data-table';
import { CustomFieldsForm } from '@/components/console/custom-fields-form';
import { MemberAdmin, MemberStateBadge } from '@/components/console/member-admin';
import { InviteDialog, InvitesList } from '@/components/console/invites';
import { SidePanel } from '@/components/console/side-panel';
import { JoinRequests } from '@/components/join-requests';
import { useSession } from '@/components/session-provider';
import { Button, IconButton } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, TextInput } from '@/components/ui/forms';
import { Avatar, Card, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import { importPeople, type RowResult } from '@/lib/people/actions';
import { useDb } from '@/lib/use-db';

type Member = Tables<'memberships'> & {
  profiles: Pick<Tables<'profiles'>, 'full_name' | 'phone' | 'locale'>;
  roles: Pick<Tables<'roles'>, 'key' | 'name'>;
  sites: Pick<Tables<'sites'>, 'name'>;
};
type Role = Tables<'roles'> & { role_permissions: Array<{ permission_key: string }> };
type Tab = 'people' | 'invites' | 'matrix';
const PERM_GROUPS = [
  'task',
  'readiness',
  'template',
  'schedule',
  'inventory',
  'people',
  'attendance',
  'reports',
  'audit',
  'settings',
] as const;

/** الموظفون (البرومبت §10.8.7) — بيانات حقيقية من Supabase. */
export default function PeoplePage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const now = useNow();
  const { session } = useSession();
  const companyId = session?.company?.id ?? null;
  const [tab, setTab] = useState<Tab>('people');
  const [open, setOpen] = useState<Member | null>(null);
  const [inviting, setInviting] = useState(false);
  const [invitesVersion, setInvitesVersion] = useState(0);
  // بعد معالج "أنشئ شركتك": ?invite=1 يفتح الدعوة مباشرة
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('invite')) return;
    const id = setTimeout(() => setInviting(true), 0);
    return () => clearTimeout(id);
  }, []);
  const [importing, setImporting] = useState(false);

  const members = useDb<Member[]>(companyId && `members:${companyId}`, (db) =>
    db
      .from('memberships')
      .select('*, profiles(full_name, phone, locale), roles(key, name), sites(name)')
      .eq('company_id', companyId!)
      .order('created_at'),
  );
  const roles = useDb<Role[]>(companyId && `roles:${companyId}`, (db) =>
    db
      .from('roles')
      .select('*, role_permissions(permission_key)')
      .eq('company_id', companyId!)
      .order('created_at'),
  );
  const perms = useDb<Tables<'permissions'>[]>('permissions', (db) =>
    db.from('permissions').select('*').order('key'),
  );
  const docs = useDb<Tables<'person_documents'>[]>(companyId && `docs:${companyId}`, (db) =>
    db.from('person_documents').select('*').eq('company_id', companyId!),
  );
  const docTypes = useDb<Tables<'document_types'>[]>(companyId && `doc-types:${companyId}`, (db) =>
    db.from('document_types').select('*').eq('company_id', companyId!).order('created_at'),
  );
  const [newDoc, setNewDoc] = useState({ type: '', expires: '' });
  const sites = useDb<Tables<'sites'>[]>(companyId && `sites:${companyId}`, (db) =>
    db.from('sites').select('*').eq('company_id', companyId!),
  );
  const seats = useDb<{ used: number; limit: number | null } | null>(
    companyId && `seats:${companyId}:${invitesVersion}`,
    (db) => db.rpc('company_seats') as never,
  );
  const canManage = useDb<boolean>(companyId && `can:${companyId}`, (db) =>
    db.rpc('i_can', { perm: 'people.manage' }),
  );
  // الدعوة والاستيراد في نطاق صاحبها (المشرف لموقعه)؛ القاعدة تفرض النطاق
  const canInvite = useDb<boolean>(companyId && `can-invite:${companyId}`, (db) =>
    db.rpc('i_can', { perm: 'people.invite' }),
  );
  const [showRemoved, setShowRemoved] = useState(false);
  const removedCount = (members.data ?? []).filter((m) => memberState(m) === 'removed').length;
  const rows = (members.data ?? []).filter((m) => showRemoved || memberState(m) !== 'removed');
  const departments = useDb<Tables<'departments'>[]>(
    companyId && `departments:${companyId}`,
    (db) => db.from('departments').select('*').eq('company_id', companyId!).order('created_at'),
  );
  const personFields = useDb<Tables<'custom_field_defs'>[]>(
    companyId && `fields-person:${companyId}`,
    (db) =>
      db
        .from('custom_field_defs')
        .select('*')
        .eq('company_id', companyId!)
        .eq('entity', 'person')
        .order('created_at'),
  );
  const [addingRole, setAddingRole] = useState(false);

  // صلاحياتي أنا: لا أمنح صلاحية لا أملكها (تفرضها القاعدة، ونعكسها هنا بتعطيل الخانة)
  const myRoleId = session?.memberships.find((m) => m.id === session.claims.membership_id)?.role_id;
  const myPerms = new Set(
    roles.data?.find((r) => r.id === myRoleId)?.role_permissions.map((x) => x.permission_key),
  );

  const name = (x: unknown) => lt(x as LocalizedText, locale);
  const db = async () => (await import('@/lib/supabase/client')).supabaseBrowser();
  const updateMember = async (patch: Partial<Tables<'memberships'>>) => {
    if (!open) return false;
    const { data, error } = await (
      await db()
    )
      .from('memberships')
      .update(patch)
      .eq('id', open.id)
      .select('*, profiles(full_name, phone, locale), roles(key, name), sites(name)')
      .single();
    if (error || !data) return false;
    setOpen(data as Member);
    members.reload();
    return true;
  };
  const docState = (userId: string) => {
    const d = docs.data?.find((x) => x.user_id === userId);
    if (!d) return null;
    const days = d.expires_at
      ? (new Date(d.expires_at).getTime() - now.getTime()) / 86_400_000
      : -1;
    return days < 0 ? 'expired' : days <= 30 ? 'soon' : 'ok';
  };

  const togglePermission = async (role: Role, key: string, on: boolean) => {
    const db = (await import('@/lib/supabase/client')).supabaseBrowser();
    const res = on
      ? await db
          .from('role_permissions')
          .insert({ company_id: role.company_id, role_id: role.id, permission_key: key })
      : await db.from('role_permissions').delete().eq('role_id', role.id).eq('permission_key', key);
    if (!res.error) roles.reload();
  };

  if (members.error) {
    return (
      <InlineAlert
        tone="danger"
        icon={TriangleAlert}
        title={t('console.people.loadError')}
        action={
          <Button size="console" variant="secondary" icon={RotateCw} onClick={members.reload}>
            {t('common.retry')}
          </Button>
        }
      />
    );
  }

  return (
    <>
      <PageHeader
        title={t('console.nav.people')}
        description={
          seats.data?.limit
            ? t('console.people.seats', { used: seats.data.used, limit: seats.data.limit })
            : t('console.people.description')
        }
        actions={
          canInvite.data && (
            <>
              <Button
                size="console"
                variant="secondary"
                icon={FileSpreadsheet}
                onClick={() => setImporting(true)}
              >
                {t('console.people.import')}
              </Button>
              <Button size="console" icon={QrCode} onClick={() => setInviting(true)}>
                {t('console.people.invite')}
              </Button>
            </>
          )
        }
      />

      <div role="tablist" className="flex gap-1 border-b border-border">
        {(['people', 'invites', 'matrix'] as Tab[]).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              'min-h-touch-console border-b-2 px-4 text-label font-semibold',
              tab === k ? 'border-primary text-primary' : 'border-transparent text-text-secondary',
            )}
          >
            {t(`console.people.tabs.${k}`)}
          </button>
        ))}
      </div>

      {tab === 'people' && (
        <JoinRequests surface="console" roles={canManage.data ? (roles.data ?? []) : undefined} />
      )}

      {tab === 'invites' ? (
        companyId && <InvitesList companyId={companyId} version={invitesVersion} />
      ) : tab === 'people' ? (
        members.loading && !members.data ? (
          <Skeleton className="h-96 rounded-lg" />
        ) : (
          <>
            {removedCount > 0 && (
              <label className="inline-flex min-h-touch-console items-center gap-2 self-start text-label">
                <input
                  type="checkbox"
                  checked={showRemoved}
                  onChange={(e) => setShowRemoved(e.target.checked)}
                  className="size-5 accent-primary"
                />
                {t('console.people.team.showRemoved')} ({fmt.number(removedCount)})
              </label>
            )}
            <DataTable
              rows={rows}
              getId={(m) => m.id}
              storageKey="people-live"
              exportName="people"
              activeId={open?.id}
              onOpen={setOpen}
              columns={[
                {
                  id: 'name',
                  header: t('console.people.name'),
                  sort: (m) => name(m.profiles.full_name),
                  csv: (m) => name(m.profiles.full_name),
                  cell: (m) => (
                    <span className="flex items-center gap-3">
                      <Avatar name={name(m.profiles.full_name)} size={32} />
                      <span className="flex flex-col">
                        <span className="font-semibold">{name(m.profiles.full_name)}</span>
                        {m.title && (
                          <span className="text-caption text-text-secondary">{name(m.title)}</span>
                        )}
                      </span>
                    </span>
                  ),
                },
                {
                  id: 'role',
                  header: t('console.people.role'),
                  sort: (m) => m.roles.key,
                  csv: (m) => name(m.roles.name),
                  cell: (m) => name(m.roles.name),
                },
                {
                  id: 'site',
                  header: t('console.panel.site'),
                  csv: (m) => name(m.sites.name),
                  cell: (m) => name(m.sites.name),
                },
                {
                  id: 'phone',
                  header: t('console.people.phone'),
                  numeric: true,
                  csv: (m) => m.profiles.phone ?? '',
                  cell: (m) => <span dir="ltr">{m.profiles.phone}</span>,
                },
                {
                  id: 'lang',
                  header: t('common.language'),
                  cell: (m) => m.profiles.locale.toUpperCase(),
                },
                {
                  id: 'doc',
                  header: t('account.documents'),
                  cell: (m) => {
                    const s = docState(m.user_id);
                    if (!s) return '—';
                    return (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 text-label font-semibold',
                          s === 'expired'
                            ? 'text-status-blocked'
                            : s === 'soon'
                              ? 'text-status-checking'
                              : 'text-status-ready',
                        )}
                      >
                        <FileBadge aria-hidden size={16} />
                        {t(`console.people.doc.${s}`)}
                      </span>
                    );
                  },
                },
                {
                  id: 'status',
                  header: t('console.tasks.status'),
                  sort: (m) => memberState(m),
                  csv: (m) => t(`console.people.team.state.${memberState(m)}`),
                  cell: (m) => <MemberStateBadge state={memberState(m)} />,
                },
              ]}
            />
          </>
        )
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-label">
            <caption className="p-4 text-start text-caption text-text-secondary">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex flex-col gap-1">
                  <span>{t('console.people.matrixHint')}</span>
                  <span>{t('console.people.team.matrixScope')}</span>
                </span>
                {canManage.data && (
                  <Button
                    size="console"
                    variant="tertiary"
                    icon={Plus}
                    onClick={() => setAddingRole(true)}
                  >
                    {t('console.people.addRole')}
                  </Button>
                )}
              </span>
            </caption>
            <thead>
              <tr className="border-b border-border">
                <th
                  scope="col"
                  className="p-3 text-start text-caption font-semibold text-text-secondary"
                >
                  {t('console.people.permission')}
                </th>
                {roles.data?.map((r) => {
                  const used = members.data?.some((m) => m.role_id === r.id);
                  return (
                    <th
                      key={r.id}
                      scope="col"
                      className="p-3 text-center text-caption font-semibold text-text-secondary"
                    >
                      <span className="inline-flex items-center gap-1">
                        {name(r.name)}
                        {!r.is_system && canManage.data && !used && (
                          <IconButton
                            size="compact"
                            icon={Trash2}
                            label={t('console.people.deleteRole', { role: name(r.name) })}
                            onClick={async () => {
                              const { error } = await (
                                await db()
                              )
                                .from('roles')
                                .delete()
                                .eq('id', r.id);
                              if (!error) roles.reload();
                            }}
                          />
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {PERM_GROUPS.filter((g) => perms.data?.some((p) => p.key.startsWith(`${g}.`))).map(
                (g) => [
                  <tr key={g} className="bg-bg">
                    <th
                      scope="colgroup"
                      colSpan={(roles.data?.length ?? 0) + 1}
                      className="px-3 py-2 text-start text-caption font-bold text-text-secondary"
                    >
                      {t(`console.people.team.groups.${g}`)}
                    </th>
                  </tr>,
                  ...(perms.data ?? [])
                    .filter((p) => p.key.startsWith(`${g}.`))
                    .map((p) => (
                      <tr key={p.key} className="border-b border-border last:border-0">
                        <th scope="row" className="p-3 text-start font-semibold">
                          {name(p.label)}
                        </th>
                        {roles.data?.map((r) => (
                          <td key={r.id} className="p-3 text-center">
                            <input
                              type="checkbox"
                              aria-label={`${name(r.name)}: ${name(p.label)}`}
                              checked={r.role_permissions.some((x) => x.permission_key === p.key)}
                              disabled={
                                r.key === 'owner' ||
                                !canManage.data ||
                                !myPerms.has(p.key) ||
                                // دور أعلى مني لا أعدّله (تفرضه القاعدة أيضاً)
                                !r.role_permissions.every((x) => myPerms.has(x.permission_key))
                              }
                              title={
                                canManage.data && !myPerms.has(p.key)
                                  ? t('console.people.cannotGrant')
                                  : undefined
                              }
                              onChange={(e) => togglePermission(r, p.key, e.target.checked)}
                              className="size-5 accent-primary"
                            />
                          </td>
                        ))}
                      </tr>
                    )),
                ],
              )}
            </tbody>
          </table>
        </Card>
      )}

      <SidePanel
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? name(open.profiles.full_name) : ''}
        subtitle={
          open && (
            <span className="text-label text-text-secondary">
              {name(open.roles.name)} · {name(open.sites.name)}
            </span>
          )
        }
      >
        {open && (
          <div className="flex flex-col gap-5">
            <MemberAdmin
              key={open.id}
              membershipId={open.id}
              name={name(open.profiles.full_name)}
              roleId={open.role_id}
              roles={roles.data ?? []}
              onChanged={async () => {
                members.reload();
                const { data } = await (
                  await db()
                )
                  .from('memberships')
                  .select('*, profiles(full_name, phone, locale), roles(key, name), sites(name)')
                  .eq('id', open.id)
                  .single();
                if (data) setOpen(data as Member);
              }}
            />
            <Field htmlFor="dept-change" label={t('console.people.department')}>
              <select
                id="dept-change"
                value={open.department_id ?? ''}
                disabled={!canManage.data}
                onChange={(e) => void updateMember({ department_id: e.target.value || null })}
                className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
              >
                <option value="">{t('console.people.noDepartment')}</option>
                {departments.data
                  ?.filter((d) => !d.site_id || d.site_id === open.site_id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {name(d.name)}
                    </option>
                  ))}
              </select>
            </Field>
            <section className="flex flex-col gap-2">
              <h3 className="text-label font-bold">{t('console.customFields.title')}</h3>
              <CustomFieldsForm
                key={open.id}
                id={`person-${open.id}`}
                defs={personFields.data ?? []}
                values={(open.custom as Record<string, string | number | null>) ?? {}}
                readOnly={!canManage.data}
                onSave={(custom) => updateMember({ custom })}
              />
            </section>
            <section className="flex flex-col gap-2">
              <h3 className="text-label font-bold">{t('account.documents')}</h3>
              {(docs.data ?? []).filter((d) => d.user_id === open.user_id).length === 0 && (
                <p className="text-label text-text-secondary">—</p>
              )}
              {(docs.data ?? [])
                .filter((d) => d.user_id === open.user_id)
                .map((d) => {
                  const expired =
                    d.expires_at !== null && new Date(`${d.expires_at}T23:59:59`) < now;
                  return (
                    <p
                      key={d.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border p-3 text-label"
                    >
                      <span className="flex-1">{name(d.type)}</span>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 tabular-nums',
                          expired && 'font-semibold text-status-blocked',
                        )}
                      >
                        {expired && <TriangleAlert aria-hidden size={14} />}
                        {d.expires_at ? fmt.date(`${d.expires_at}T12:00:00Z`) : '—'}
                      </span>
                      {canManage.data && (
                        <IconButton
                          size="compact"
                          icon={Trash2}
                          label={t('console.people.removeDocument')}
                          onClick={async () => {
                            const { error } = await (
                              await db()
                            )
                              .from('person_documents')
                              .delete()
                              .eq('id', d.id);
                            if (!error) docs.reload();
                          }}
                        />
                      )}
                    </p>
                  );
                })}
              {canManage.data && (
                <form
                  className="flex flex-wrap items-end gap-2 border-t border-border pt-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const type = docTypes.data?.find((x) => x.id === newDoc.type);
                    if (!type) return;
                    const { error } = await (await db()).from('person_documents').insert({
                      company_id: open.company_id,
                      user_id: open.user_id,
                      type: type.name,
                      doc_type_id: type.id,
                      expires_at: newDoc.expires || null,
                    });
                    if (!error) {
                      setNewDoc({ type: '', expires: '' });
                      docs.reload();
                    }
                  }}
                >
                  <Field htmlFor="doc-type" label={t('console.people.docType')}>
                    <select
                      id="doc-type"
                      value={newDoc.type}
                      onChange={(e) => setNewDoc({ ...newDoc, type: e.target.value })}
                      className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
                    >
                      <option value="">—</option>
                      {(docTypes.data ?? []).map((x) => (
                        <option key={x.id} value={x.id}>
                          {name(x.name)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field htmlFor="doc-exp" label={t('console.people.docExpires')}>
                    <TextInput
                      id="doc-exp"
                      type="date"
                      lang="en"
                      value={newDoc.expires}
                      onChange={(e) => setNewDoc({ ...newDoc, expires: e.target.value })}
                    />
                  </Field>
                  <Button
                    type="submit"
                    size="console"
                    variant="tertiary"
                    icon={Plus}
                    disabled={!newDoc.type}
                  >
                    {t('console.people.addDocument')}
                  </Button>
                  {docTypes.data?.length === 0 && (
                    <p className="w-full text-caption text-text-secondary">
                      {t('console.people.noDocTypes')}
                    </p>
                  )}
                </form>
              )}
            </section>
          </div>
        )}
      </SidePanel>

      {addingRole && (
        <AddRoleDialog
          roles={roles.data ?? []}
          myPerms={myPerms}
          onClose={(changed) => {
            setAddingRole(false);
            if (changed) roles.reload();
          }}
        />
      )}
      {inviting && (
        <InviteDialog
          roles={roles.data ?? []}
          sites={sites.data ?? []}
          onClose={(created) => {
            setInviting(false);
            if (created) {
              setInvitesVersion((v) => v + 1);
              setTab('invites');
            }
          }}
        />
      )}
      {importing && (
        <ImportDialog
          roles={roles.data ?? []}
          sites={sites.data ?? []}
          onClose={() => {
            setImporting(false);
            members.reload();
          }}
        />
      )}
    </>
  );
}

/** دور مخصص: اسم بلغتين ونقطة بداية من دور موجود، ثم تُعدّل صلاحياته من المصفوفة. */
function AddRoleDialog({
  roles,
  myPerms,
  onClose,
}: {
  roles: Role[];
  myPerms: Set<string>;
  onClose: (changed: boolean) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [ar, setAr] = useState('');
  const [en, setEn] = useState('');
  const [base, setBase] = useState(roles.find((r) => r.key === 'worker')?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <Dialog
      open
      onClose={() => onClose(false)}
      title={t('console.people.addRole')}
      description={t('console.people.addRoleBody')}
      closeLabel={t('common.close')}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setFailed(false);
          const db = (await import('@/lib/supabase/client')).supabaseBrowser();
          const source = roles.find((r) => r.id === base);
          // المفتاح داخلي (حروف لاتينية فقط)؛ الاسم الظاهر هو ما كتبه المستخدم
          const key = `custom_${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => String.fromCharCode(97 + (b % 26))).join('')}`;
          const { data: role, error } = await db
            .from('roles')
            .insert({
              company_id: source!.company_id,
              key,
              name: { ar: ar.trim(), en: en.trim() || ar.trim() },
            })
            .select('id, company_id')
            .single();
          if (!error && role) {
            const grants = (source?.role_permissions ?? [])
              .map((p) => p.permission_key)
              .filter((k) => myPerms.has(k));
            if (grants.length)
              await db.from('role_permissions').insert(
                grants.map((permission_key) => ({
                  company_id: role.company_id,
                  role_id: role.id,
                  permission_key,
                })),
              );
          }
          setBusy(false);
          if (error) return setFailed(true);
          onClose(true);
        }}
      >
        <Field htmlFor="role-ar" label={t('console.company.nameAr')}>
          <TextInput
            id="role-ar"
            dir="rtl"
            value={ar}
            onChange={(e) => setAr(e.target.value)}
            required
          />
        </Field>
        <Field htmlFor="role-en" label={t('console.company.nameEn')}>
          <TextInput id="role-en" dir="ltr" value={en} onChange={(e) => setEn(e.target.value)} />
        </Field>
        <Field htmlFor="role-base" label={t('console.people.roleBase')}>
          <select
            id="role-base"
            value={base}
            onChange={(e) => setBase(e.target.value)}
            className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3"
          >
            {roles
              .filter((r) => r.key !== 'owner')
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {lt(r.name as LocalizedText, locale)}
                </option>
              ))}
          </select>
        </Field>
        {failed && (
          <p
            role="alert"
            className="inline-flex items-center gap-2 text-label font-semibold text-status-blocked"
          >
            <CircleAlert aria-hidden size={18} />
            {t('console.people.addRoleFailed')}
          </p>
        )}
        <Button
          type="submit"
          size="console"
          icon={Plus}
          loading={busy}
          disabled={ar.trim().length < 2 || !base}
        >
          {t('console.people.addRole')}
        </Button>
      </form>
    </Dialog>
  );
}

function ImportDialog({
  roles,
  sites,
  onClose,
}: {
  roles: Role[];
  sites: Tables<'sites'>[];
  onClose: () => void;
}) {
  const t = useTranslations();
  const [rows, setRows] = useState<Array<Record<string, string>> | null>(null);
  const [results, setResults] = useState<RowResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const locale = useLocale() as Locale;
  const roleOf = (key: string) => roles.find((r) => r.key === key);
  const { session } = useSession();
  const currentSite = sites.find((s) => s.id === session?.claims.site_id) ?? sites[0];

  // الأعمدة: الاسم، الجوال، الإيميل، الدور، الموقع، اللغة — بالعربي أو الإنجليزي
  const read = async (file: File) => {
    const { default: readXlsx } = await import('read-excel-file');
    const sheet = await readXlsx(file);
    const [header, ...body] = sheet;
    const norm = (h: unknown) =>
      String(h ?? '')
        .trim()
        .toLowerCase();
    // الدور يُكتب بمفتاحه أو باسمه بأي لغة ("أمين المستودع" أو "warehouse_keeper")
    const roleKey = (v: string) =>
      !norm(v)
        ? 'worker'
        : (roles.find(
            (r) =>
              r.key === norm(v) ||
              Object.values(r.name as Record<string, string>).some((n) => norm(n) === norm(v)),
          )?.key ?? v);
    const col = (...names: string[]) => header?.findIndex((h) => names.includes(norm(h))) ?? -1;
    const idx = {
      name: col('name', 'الاسم'),
      phone: col('phone', 'الجوال', 'mobile'),
      email: col('email', 'الإيميل', 'البريد'),
      role: col('role', 'الدور'),
      site: col('site', 'الموقع'),
      locale: col('language', 'locale', 'اللغة'),
    };
    setRows(
      body
        .filter((r) => r.some((c) => c !== null && String(c).trim() !== ''))
        .map((r) => {
          const cell = (i: number) => (i >= 0 ? String(r[i] ?? '').trim() : '');
          const siteName = cell(idx.site);
          const site =
            sites.find((s) => Object.values(s.name as Record<string, string>).includes(siteName)) ??
            currentSite;
          return {
            name: cell(idx.name),
            phone: cell(idx.phone),
            email: cell(idx.email),
            role: roleKey(cell(idx.role)),
            siteId: site?.id ?? '',
            locale: cell(idx.locale) || 'ar',
          };
        }),
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={t('console.people.importTitle')}
      description={t('console.people.importBody')}
      closeLabel={t('common.close')}
      footer={
        rows && !results ? (
          <Button
            size="console"
            fullWidth
            icon={Upload}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              const res = await importPeople(rows);
              setBusy(false);
              if (res.ok) setResults(res.results);
            }}
          >
            {t('console.people.importRun', { count: rows.length })}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        <p className="rounded-lg bg-bg p-3 text-caption text-text-secondary">
          {t('console.people.importColumns')}
        </p>
        {!rows && (
          <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border-input text-label font-semibold text-primary hover:bg-primary-subtle">
            <FileSpreadsheet aria-hidden size={32} />
            {t('console.people.chooseFile')}
            <input
              type="file"
              accept=".xlsx"
              className="sr-only"
              onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
            />
          </label>
        )}
        {rows && (
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {rows.map((r, i) => {
              const res = results?.find((x) => x.row === i + 1);
              const role = roleOf(r.role ?? '');
              return (
                <li key={i} className="flex items-center gap-3 px-3 py-2 text-label">
                  <span className="w-6 tabular-nums text-text-tertiary">{i + 1}</span>
                  <span className="flex-1 truncate font-semibold">{r.name || '—'}</span>
                  <span dir="ltr" className="text-text-secondary">
                    {r.phone}
                  </span>
                  {role ? (
                    <span className="text-text-secondary">
                      {lt(role.name as LocalizedText, locale)}
                    </span>
                  ) : (
                    !res && (
                      <span className="inline-flex items-center gap-1 font-semibold text-status-blocked">
                        <CircleAlert aria-hidden size={16} />
                        {t('console.people.rowErrors.role', { role: r.role ?? '' })}
                      </span>
                    )
                  )}
                  {res &&
                    (res.ok ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-status-ready">
                        <CircleCheck aria-hidden size={16} />
                        {t('console.people.rowAdded')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-status-blocked">
                        <CircleAlert aria-hidden size={16} />
                        {t(`console.people.rowErrors.${res.error}`)}
                      </span>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
        {results && (
          <p role="status" className="text-label font-semibold">
            {t('console.people.importResults', {
              ok: results.filter((r) => r.ok).length,
              failed: results.filter((r) => !r.ok).length,
            })}
          </p>
        )}
      </div>
    </Dialog>
  );
}
