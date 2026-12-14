'use client';

import { isLate, type ItemState } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import type { Tables } from '@tick/db-types';
import { Kanban, Plus, RotateCw, Rows3, TriangleAlert, UserRoundCog } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { DataTable, type Column } from '@/components/console/data-table';
import { LiveTaskPanel } from '@/components/console/live-task-panel';
import { useTerm } from '@/components/console/use-term';
import { LiveTaskCard, outcomeOf } from '@/components/field/live-task';
import { useSession } from '@/components/session-provider';
import { StatusBadge } from '@/components/status-badge';
import { badgeFor } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, QuantityStepper, SearchInput, TextInput } from '@/components/ui/forms';
import { Avatar, InlineAlert, Skeleton } from '@/components/ui/primitives';
import { ReadinessRing } from '@/components/ui/readiness-ring';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt, useNow } from '@/lib/format';
import type { Category } from '@/lib/inventory';
import { PRE_START, rpc, useTasks, useUnitNames, type TaskError, type TaskRow } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Filter = 'all' | 'attention' | 'blocked' | 'late' | 'completed';
type View = 'table' | 'board';
type Member = {
  user_id: string;
  site_id: string;
  role_id: string;
  profiles: { full_name: unknown };
};
const BOARD: Array<{ key: string; statuses: string[] }> = [
  { key: 'checking', statuses: ['new', 'checking'] },
  { key: 'blocked', statuses: ['blocked'] },
  { key: 'ready', statuses: ['ready'] },
  { key: 'inProgress', statuses: ['in_progress'] },
  { key: 'pendingApproval', statuses: ['pending_approval'] },
  { key: 'completed', statuses: ['completed'] },
];

export default function TasksPage() {
  return (
    <Suspense>
      <TasksScreen />
    </Suspense>
  );
}

/** المهام (البرومبت §10.8.2) من القاعدة: جدول ولوحة، فلاتر، إنشاء مهمة، لوح جانبي، وإعادة إسناد جماعية. */
function TasksScreen() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const term = useTerm();
  const now = useNow(10_000);
  const fmt = useFmt();
  const params = useSearchParams();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const tasks = useTasks('console');
  const unitLabel = useUnitNames();
  const sites = useDb<Tables<'sites'>[]>(co && `sites:${co}`, (db) =>
    db.from('sites').select('*').eq('company_id', co!).order('created_at'),
  );
  const members = useDb<Member[]>(co && `members-min:${co}`, (db) =>
    db
      .from('memberships')
      .select('user_id, site_id, role_id, profiles(full_name)')
      .eq('company_id', co!)
      .eq('active', true),
  );
  const roles = useDb<Tables<'roles'>[]>(co && `roles-min:${co}`, (db) =>
    db.from('roles').select('*').eq('company_id', co!).order('created_at'),
  );
  const cats = useDb<Category[]>(co && `cats:${co}`, (db) =>
    db.from('item_categories').select('*').eq('company_id', co!),
  );
  const canCreate = useDb<boolean>(co && `can-schedule:${co}`, (db) =>
    db.rpc('i_can', { perm: 'task.create' }),
  );
  const canApprove = useDb<boolean>(co && `can-approve:${co}`, (db) =>
    db.rpc('i_can', { perm: 'task.approve' }),
  );
  const [filter, setFilter] = useState<Filter[]>([(params.get('f') as Filter) ?? 'all']);
  const [view, setView] = useState<View>('table');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(params.get('task'));
  const [creating, setCreating] = useState(false);

  const memberList = (members.data ?? []).map((m) => ({
    user_id: m.user_id,
    site_id: m.site_id,
    role_id: m.role_id,
    name: lt(m.profiles.full_name as LocalizedText, locale),
  }));
  const roleList = (roles.data ?? [])
    .filter((r) => r.key !== 'owner')
    .map((r) => ({ id: r.id, name: lt(r.name as LocalizedText, locale) }));
  const siteName = (id: string) =>
    lt((sites.data?.find((s) => s.id === id)?.name ?? { ar: '—' }) as LocalizedText, locale);
  const match: Record<Filter, (x: TaskRow) => boolean> = {
    all: (x) => x.status !== 'cancelled',
    attention: (x) => ['blocked', 'pending_approval'].includes(x.status) || x.flagged,
    blocked: (x) => x.status === 'blocked',
    late: (x) => isLate(x.status, new Date(x.due_at), now),
    completed: (x) => x.status === 'completed',
  };
  const all = tasks.data ?? [];
  const needle = q.trim().toLowerCase();
  const rows = all.filter(
    (x) =>
      match[filter[0]!](x) &&
      (!needle ||
        `${x.code} ${Object.values(x.title as Record<string, string>).join(' ')}`
          .toLowerCase()
          .includes(needle)),
  );

  const columns: Column<TaskRow>[] = [
    {
      id: 'ring',
      header: t('readiness.title'),
      width: '4.5rem',
      cell: (x) => {
        const active = PRE_START.includes(x.status);
        const states = x.task_requirements.map((r) => r.state as ItemState);
        return (
          <ReadinessRing
            size="sm"
            states={active ? states : []}
            outcome={active ? outcomeOf(states) : 'ready'}
            label={t('readiness.ringA11y', {
              met: states.filter((s) => s === 'met').length,
              total: states.length,
            })}
          />
        );
      },
    },
    {
      id: 'title',
      header: term('task'),
      sort: (x) => lt(x.title as LocalizedText, locale),
      csv: (x) => lt(x.title as LocalizedText, locale),
      cell: (x) => (
        <span className="flex flex-col">
          <span className="font-semibold">{lt(x.title as LocalizedText, locale)}</span>
          <span className="text-caption tabular-nums text-text-secondary">{x.code}</span>
        </span>
      ),
    },
    {
      id: 'status',
      header: t('console.tasks.status'),
      sort: (x) => x.status,
      csv: (x) => t(`status.${badgeFor(x.status)}`),
      cell: (x) => (
        <span className="flex flex-wrap gap-1.5">
          <StatusBadge status={badgeFor(x.status)} />
          {isLate(x.status, new Date(x.due_at), now) && <StatusBadge status="late" />}
        </span>
      ),
    },
    {
      id: 'assignee',
      header: t('readiness.assignee'),
      sort: (x) => (x.assignee ? lt(x.assignee.full_name as LocalizedText, locale) : ''),
      csv: (x) =>
        x.assignee ? lt(x.assignee.full_name as LocalizedText, locale) : t('tasks.groupTask'),
      cell: (x) =>
        x.assignee ? (
          <span className="inline-flex items-center gap-2">
            <Avatar name={lt(x.assignee.full_name as LocalizedText, locale)} size={28} />
            {lt(x.assignee.full_name as LocalizedText, locale)}
          </span>
        ) : (
          <span className="text-text-secondary">{t('tasks.groupTask')}</span>
        ),
    },
    {
      id: 'due',
      header: t('console.panel.dueAt'),
      numeric: true,
      sort: (x) => x.due_at,
      csv: (x) => x.due_at,
      cell: (x) => {
        const d = fmt.due(x.due_at, now);
        return (
          <span className="flex flex-col">
            <span>{fmt.time(x.due_at)}</span>
            {!['completed', 'cancelled'].includes(x.status) && (
              <span
                className={cn(
                  'text-caption',
                  d.late ? 'font-semibold text-status-late' : 'text-text-secondary',
                )}
              >
                {d.text}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: 'site',
      header: t('console.panel.site'),
      sort: (x) => siteName(x.site_id),
      csv: (x) => siteName(x.site_id),
      cell: (x) => siteName(x.site_id),
    },
    {
      id: 'priority',
      header: t('console.tasks.priority'),
      defaultHidden: true,
      sort: (x) => x.priority,
      csv: (x) => t(`priority.${x.priority as 'normal'}`),
      cell: (x) => t(`priority.${x.priority as 'normal'}`),
    },
  ];

  return (
    <>
      <PageHeader
        title={term('task', 'plural')}
        description={t('console.tasks.description')}
        actions={
          <>
            <div
              role="radiogroup"
              aria-label={t('console.tasks.view')}
              className="inline-flex rounded-lg border border-border bg-surface p-1"
            >
              {(
                [
                  ['table', Rows3],
                  ['board', Kanban],
                ] as const
              ).map(([v, Icon]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    'inline-flex min-h-touch-compact items-center gap-2 rounded-md px-3 text-label font-semibold',
                    view === v ? 'bg-primary text-on-primary' : 'text-text-secondary',
                  )}
                >
                  <Icon aria-hidden size={18} />
                  {t(`console.tasks.views.${v}`)}
                </button>
              ))}
            </div>
            {canCreate.data && (
              <Button size="console" icon={Plus} onClick={() => setCreating(true)}>
                {t('console.tasks.new')}
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="lg:w-72">
          <SearchInput
            label={t('console.tasks.search')}
            placeholder={t('console.tasks.search')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <ChipGroup
          label={t('team.filter')}
          value={filter}
          onChange={(v) => setFilter(v as Filter[])}
          options={(['all', 'attention', 'blocked', 'late', 'completed'] as Filter[]).map((f) => ({
            value: f,
            label: t(`console.tasks.filters.${f}`),
            count: all.filter(match[f]).length,
          }))}
        />
      </div>

      {tasks.error ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button size="console" variant="secondary" icon={RotateCw} onClick={tasks.reload}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : !tasks.data ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : view === 'board' ? (
        <div className="grid gap-3 overflow-x-auto pb-2 lg:grid-flow-col lg:auto-cols-[minmax(17rem,1fr)]">
          {BOARD.map((col) => {
            const items = rows.filter((x) => col.statuses.includes(x.status));
            return (
              <section
                key={col.key}
                aria-labelledby={`col-${col.key}`}
                className="flex flex-col gap-2 rounded-xl bg-bg p-2"
              >
                <h2
                  id={`col-${col.key}`}
                  className="flex items-center justify-between px-2 py-1 text-label font-bold"
                >
                  {t(`status.${col.key as 'ready'}`)}
                  <span className="tabular-nums text-text-secondary">{items.length}</span>
                </h2>
                {items.map((x) => (
                  <div
                    key={x.id}
                    onClickCapture={(e) => {
                      e.preventDefault();
                      setOpen(x.id);
                    }}
                  >
                    <LiveTaskCard task={x} now={now} showAssignee unitLabel={unitLabel} />
                  </div>
                ))}
              </section>
            );
          })}
        </div>
      ) : (
        <DataTable
          rows={rows}
          columns={columns}
          getId={(x) => x.id}
          activeId={open ?? undefined}
          onOpen={(x) => setOpen(x.id)}
          storageKey="tasks"
          exportName="tasks"
          empty={t('console.tasks.empty')}
          bulk={
            canApprove.data || canCreate.data
              ? (ids, clear) => (
                  <div className="flex items-center gap-2">
                    <UserRoundCog aria-hidden size={18} className="text-primary" />
                    <label className="sr-only" htmlFor="bulk-assign">
                      {t('console.tasks.bulkAssign')}
                    </label>
                    <select
                      id="bulk-assign"
                      defaultValue=""
                      onChange={async (e) => {
                        const who = e.target.value;
                        if (!who) return;
                        await Promise.all(
                          ids.map((id) => rpc('task_reassign', { p_task: id, p_assignee: who })),
                        );
                        clear();
                        tasks.reload();
                      }}
                      className="min-h-touch-compact rounded-md border border-border bg-surface px-2 text-label"
                    >
                      <option value="">{t('console.tasks.bulkAssign')}</option>
                      {memberList.map((m) => (
                        <option key={`${m.user_id}-${m.site_id}`} value={m.user_id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                    <Button size="compact" variant="ghost" onClick={clear}>
                      {t('common.cancel')}
                    </Button>
                  </div>
                )
              : undefined
          }
        />
      )}

      {open && (
        <LiveTaskPanel
          id={open}
          members={memberList}
          roles={roleList}
          categories={cats.data}
          canManage={Boolean(canApprove.data || canCreate.data)}
          onClose={() => setOpen(null)}
          onChanged={tasks.reload}
        />
      )}
      {creating && session?.company && (
        <CreateTaskDialog
          sites={sites.data ?? []}
          members={memberList}
          roles={roleList}
          defaultSite={session.claims.site_id ?? sites.data?.[0]?.id ?? ''}
          onClose={(id) => {
            setCreating(false);
            if (id) {
              tasks.reload();
              setOpen(id);
            }
          }}
        />
      )}
    </>
  );
}

type Published = Tables<'templates'> & {
  template_versions: Pick<Tables<'template_versions'>, 'status' | 'default_size' | 'size_unit'>[];
};

/** مهمة جديدة من قالب منشور: الموقع، الحجم، الموعد، والمنفذ (شخص أو مجموعة). */
function CreateTaskDialog({
  sites,
  members,
  roles,
  defaultSite,
  onClose,
}: {
  sites: Tables<'sites'>[];
  members: Array<{ user_id: string; site_id: string; name: string }>;
  roles: Array<{ id: string; name: string }>;
  defaultSite: string;
  onClose: (id: string | null) => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const templates = useDb<Published[]>(co && `tpl-published:${co}`, (db) =>
    db
      .from('templates')
      .select('*, template_versions(status, default_size, size_unit)')
      .eq('company_id', co!)
      .eq('active', true)
      .order('created_at'),
  );
  const published = (templates.data ?? []).filter((x) =>
    x.template_versions.some((v) => v.status === 'published'),
  );
  const [tplId, setTplId] = useState('');
  const tpl = published.find((x) => x.id === tplId) ?? published[0];
  const version = tpl?.template_versions.find((v) => v.status === 'published');
  const [site, setSite] = useState(defaultSite);
  const [size, setSize] = useState<number | null>(null);
  const [due, setDue] = useState(() => {
    const d = new Date(Date.now() + 2 * 3_600_000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [who, setWho] = useState('');
  const [priority, setPriority] = useState<string[]>(['normal']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const select = 'min-h-touch-console w-full rounded-lg border border-border-input bg-surface px-3';

  return (
    <Dialog
      open
      onClose={() => onClose(null)}
      title={t('console.tasks.new')}
      closeLabel={t('common.close')}
      footer={
        <div className="flex w-full flex-col gap-2">
          {error && (
            <p role="alert" className="text-label font-semibold text-status-blocked">
              {t(`run.errors.${error}`)}
            </p>
          )}
          <Button
            size="console"
            fullWidth
            icon={Plus}
            loading={busy}
            disabled={!tpl || !site || !who || !due}
            onClick={async () => {
              setBusy(true);
              setError(null);
              const { data, error: e } = await rpc<string>('task_create', {
                p_template: tpl!.id,
                p_site: site,
                p_due_at: new Date(due).toISOString(),
                p_size: size ?? Number(version?.default_size ?? 1),
                p_assignee: who.startsWith('role:') ? null : who,
                p_assignee_role: who.startsWith('role:') ? who.slice(5) : null,
                p_priority: priority[0],
              });
              setBusy(false);
              if (e) return setError(e.code);
              onClose(data);
            }}
          >
            {t('console.tasks.create')}
          </Button>
        </div>
      }
    >
      {!templates.data ? (
        <Skeleton className="h-64 rounded-lg" />
      ) : published.length === 0 ? (
        <p className="text-label text-text-secondary">{t('console.tasks.noTemplates')}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <Field htmlFor="nt-tpl" label={t('console.panel.template')}>
            <select
              id="nt-tpl"
              value={tpl?.id ?? ''}
              onChange={(e) => {
                setTplId(e.target.value);
                setSize(null);
              }}
              className={select}
            >
              {published.map((x) => (
                <option key={x.id} value={x.id}>
                  {lt(x.name as LocalizedText, locale)}
                </option>
              ))}
            </select>
          </Field>
          <Field htmlFor="nt-site" label={t('console.panel.site')}>
            <select
              id="nt-site"
              value={site}
              onChange={(e) => {
                setSite(e.target.value);
                setWho('');
              }}
              className={select}
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {lt(s.name as LocalizedText, locale)}
                </option>
              ))}
            </select>
          </Field>
          {version && (
            <QuantityStepper
              value={size ?? Number(version.default_size)}
              onChange={setSize}
              unit={lt(version.size_unit as LocalizedText, locale)}
              label={t('console.panel.size')}
              decreaseLabel={t('receive.decrease')}
              increaseLabel={t('receive.increase')}
              step={Number(version.default_size) >= 50 ? 10 : 1}
            />
          )}
          <Field htmlFor="nt-due" label={t('console.panel.dueAt')}>
            <TextInput
              id="nt-due"
              type="datetime-local"
              lang="en"
              value={due}
              onChange={(e) => setDue(e.target.value)}
            />
          </Field>
          <Field htmlFor="nt-who" label={t('readiness.assignee')}>
            <select
              id="nt-who"
              value={who}
              onChange={(e) => setWho(e.target.value)}
              className={select}
            >
              <option value="">—</option>
              {members
                .filter((m) => m.site_id === site)
                .map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.name}
                  </option>
                ))}
              {roles.map((r) => (
                <option key={r.id} value={`role:${r.id}`}>
                  {t('console.tasks.groupOf', { role: r.name })}
                </option>
              ))}
            </select>
          </Field>
          <ChipGroup
            label={t('console.tasks.priority')}
            value={priority}
            onChange={(v) => setPriority(v.length ? v : priority)}
            options={(['normal', 'high', 'urgent'] as const).map((p) => ({
              value: p,
              label: t(`priority.${p}`),
            }))}
          />
        </div>
      )}
    </Dialog>
  );
}
