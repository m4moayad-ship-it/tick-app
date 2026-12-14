'use client';

import type { Tables } from '@tick/db-types';
import type { TaskStatus } from '@tick/domain';
import type { Locale } from '@tick/i18n';
import { addDays } from '@tick/domain';
import {
  CalendarOff,
  CalendarPlus,
  Pause,
  Play,
  Repeat,
  RotateCw,
  TriangleAlert,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { PageHeader } from '@/components/console/console-shell';
import { CalendarsTab } from '@/components/console/scheduling/calendars-tab';
import {
  ScheduleEditor,
  type MemberOption,
  type RoleOption,
  type TemplateOption,
} from '@/components/console/scheduling/schedule-editor';
import { ShiftsTab } from '@/components/console/scheduling/shifts-tab';
import { useModules } from '@/lib/modules';
import { useSession } from '@/components/session-provider';
import { badgeFor } from '@/components/status';
import { Button } from '@/components/ui/button';
import { Card, InlineAlert, Skeleton, StateMessage } from '@/components/ui/primitives';
import { Illustration } from '@/components/illustrations';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import {
  riyadhToday,
  useCalendars,
  useRecurrenceText,
  useSchedules,
  useShifts,
  useWeek,
  type Schedule,
} from '@/lib/scheduling';
import { rpc } from '@/lib/tasks';
import { useDb } from '@/lib/use-db';

type Tab = 'schedules' | 'calendars' | 'shifts';
type TemplateRow = Pick<Tables<'templates'>, 'id' | 'name' | 'active'> & {
  template_versions: Array<
    Pick<Tables<'template_versions'>, 'status' | 'default_size' | 'size_unit'>
  >;
};
type MemberRow = { user_id: string; role_id: string; profiles: { full_name: unknown } };

const CHIP: Record<string, string> = {
  planned: 'border-s-primary bg-primary-subtle text-text',
  new: 'border-s-status-new bg-status-new-subtle text-text',
  checking: 'border-s-status-checking bg-status-checking-subtle text-text',
  blocked: 'border-s-status-blocked bg-status-blocked-subtle text-text',
  ready: 'border-s-status-ready bg-status-ready-subtle text-text',
  inProgress: 'border-s-status-ready bg-status-ready-subtle text-text',
  pendingApproval: 'border-s-status-checking bg-status-checking-subtle text-text',
  completed: 'border-s-status-completed bg-status-completed-subtle text-text',
  cancelled: 'border-s-border-strong bg-bg text-text-tertiary line-through',
  skipped: 'border-s-border-strong bg-bg text-text-tertiary line-through',
};

/** الجداول والتقويمات والمناوبات (البرومبت §10.8.4) — من قاعدة البيانات */
export default function SchedulesPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const describe = useRecurrenceText();
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const modules = useModules();
  const [tab, setTab] = useState<Tab>('schedules');
  const [siteId, setSiteId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Schedule | 'new' | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const today = riyadhToday();

  const sites = useDb<Tables<'sites'>[]>(co && `sites:${co}`, (db) =>
    db.from('sites').select('*').eq('company_id', co!).order('created_at'),
  );
  const site = siteId ?? session?.claims.site_id ?? sites.data?.[0]?.id ?? null;
  const canManage = useDb<boolean>(co && `can-schedule:${co}`, (db) =>
    db.rpc('i_can', { perm: 'schedule.manage' }),
  );
  const schedules = useSchedules(site);
  const shifts = useShifts(site);
  const calendars = useCalendars();
  const week = useWeek(site, today, 7);
  const templates = useDb<TemplateRow[]>(
    co && `templates-min:${co}`,
    (db) =>
      db
        .from('templates')
        .select('id, name, active, template_versions(status, default_size, size_unit)')
        .eq('company_id', co!)
        .eq('active', true)
        .order('created_at') as never,
  );
  const members = useDb<MemberRow[]>(
    co && site && `members-site:${site}`,
    (db) =>
      db
        .from('memberships')
        .select('user_id, role_id, profiles(full_name)')
        .eq('site_id', site!)
        .eq('active', true) as never,
  );
  const roles = useDb<Tables<'roles'>[]>(co && `roles:${co}`, (db) =>
    db.from('roles').select('*').eq('company_id', co!).order('created_at'),
  );
  const attendance = useDb<Array<Pick<Tables<'attendance'>, 'user_id'>>>(
    co && site && `present:${site}`,
    (db) =>
      db
        .from('attendance')
        .select('user_id')
        .eq('site_id', site!)
        .is('check_out_at', null)
        .gt('check_in_at', new Date(Date.now() - 16 * 3_600_000).toISOString()),
  );

  const templateOptions: TemplateOption[] = (templates.data ?? [])
    .map((x) => ({ x, v: x.template_versions.find((v) => v.status === 'published') }))
    .filter((p) => p.v)
    .map(({ x, v }) => ({
      id: x.id,
      name: x.name as LocalizedText,
      defaultSize: Number(v!.default_size),
      sizeUnit: (v!.size_unit as LocalizedText | null) ?? null,
    }));
  const memberOptions: MemberOption[] = (members.data ?? [])
    .map((m) => ({
      user_id: m.user_id,
      role_id: m.role_id,
      name: lt(m.profiles.full_name as LocalizedText, locale),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const roleOptions: RoleOption[] = (roles.data ?? []).map((r) => ({
    id: r.id,
    name: r.name as LocalizedText,
  }));
  const present = new Set((attendance.data ?? []).map((a) => a.user_id));
  const reloadAll = () => {
    schedules.reload();
    week.reload();
  };

  const tplName = (id: string) =>
    templateOptions.find((x) => x.id === id)?.name ??
    (templates.data?.find((x) => x.id === id)?.name as LocalizedText | undefined);
  const titleOf = (s: Schedule) =>
    lt((s.title as LocalizedText | null) ?? tplName(s.template_id) ?? { ar: '—', en: '—' }, locale);
  const exceptionName = (id: string) =>
    (calendars.data ?? []).flatMap((c) => c.calendar_exceptions).find((e) => e.id === id)?.name as
      LocalizedText | undefined;
  const assignText = (s: Schedule) => {
    const mode = t(
      `console.schedules.assignment.${s.assignment as 'person' | 'group' | 'shift' | 'rotation'}`,
    );
    if (s.assignment === 'person')
      return `${mode}: ${memberOptions.find((m) => m.user_id === s.assignee_id)?.name ?? '—'}`;
    if (s.assignment === 'group')
      return `${mode}: ${lt((roleOptions.find((r) => r.id === s.assignee_role_id)?.name ?? { ar: '—', en: '—' }) as LocalizedText, locale)}`;
    return `${mode}: ${lt(((shifts.data ?? []).find((x) => x.id === s.shift_id)?.name ?? { ar: '—', en: '—' }) as LocalizedText, locale)}`;
  };

  async function togglePause(s: Schedule) {
    setBusyId(s.id);
    await rpc('schedule_set_paused', {
      p_id: s.id,
      p_paused: !(s.paused || s.paused_until),
      p_until: null,
    });
    setBusyId(null);
    reloadAll();
  }

  const loadError = schedules.error || week.error || sites.error;
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const dayLabel = (day: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${day}T00:00:00Z`),
    );

  return (
    <>
      <PageHeader
        title={t('console.nav.schedules')}
        description={t('console.schedules.description')}
        actions={
          tab === 'schedules' &&
          canManage.data &&
          templateOptions.length > 0 && (
            <Button size="console" icon={CalendarPlus} onClick={() => setEditing('new')}>
              {t('console.schedules.new')}
            </Button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        {(sites.data?.length ?? 0) > 1 && (
          <>
            <label htmlFor="sched-site" className="sr-only">
              {t('console.panel.site')}
            </label>
            <select
              id="sched-site"
              value={site ?? ''}
              onChange={(e) => setSiteId(e.target.value)}
              className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3 text-label font-semibold"
            >
              {sites.data!.map((s) => (
                <option key={s.id} value={s.id}>
                  {lt(s.name as LocalizedText, locale)}
                </option>
              ))}
            </select>
          </>
        )}
        <div
          role="tablist"
          aria-label={t('console.nav.schedules')}
          className="flex gap-1 rounded-lg bg-bg p-1"
        >
          {(['schedules', 'calendars', 'shifts'] as Tab[])
            .filter((x) => x !== 'shifts' || modules.shifts)
            .map((x) => (
              <button
                key={x}
                type="button"
                role="tab"
                aria-selected={tab === x}
                onClick={() => setTab(x)}
                className={cn(
                  'min-h-touch-console rounded-md px-4 text-label font-semibold',
                  tab === x
                    ? 'bg-surface text-text shadow-sm'
                    : 'text-text-secondary hover:text-text',
                )}
              >
                {t(`console.schedules.tabs.${x}`)}
              </button>
            ))}
        </div>
      </div>

      {loadError ? (
        <InlineAlert
          tone="danger"
          icon={TriangleAlert}
          title={t('tasks.loadError')}
          action={
            <Button size="console" variant="secondary" icon={RotateCw} onClick={reloadAll}>
              {t('common.retry')}
            </Button>
          }
        />
      ) : tab === 'calendars' ? (
        calendars.data ? (
          <CalendarsTab
            calendars={calendars.data}
            canManage={Boolean(canManage.data)}
            onChanged={() => {
              calendars.reload();
              week.reload();
            }}
          />
        ) : (
          <Skeleton className="h-64 rounded-lg" />
        )
      ) : tab === 'shifts' && modules.shifts ? (
        shifts.data && site && co ? (
          <ShiftsTab
            site={site}
            companyId={co}
            shifts={shifts.data}
            members={memberOptions}
            present={present}
            canManage={Boolean(canManage.data)}
            onChanged={shifts.reload}
          />
        ) : (
          <Skeleton className="h-64 rounded-lg" />
        )
      ) : !schedules.data || !week.data ? (
        <Skeleton className="h-96 rounded-lg" />
      ) : schedules.data.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-tasks" />}
          title={t('console.schedules.empty')}
          body={
            templateOptions.length
              ? t('console.schedules.emptyBody')
              : t('console.schedules.needTemplate')
          }
        />
      ) : (
        <>
          {/* الأسبوع القادم كما سيولّده النظام فعلاً (مع الاستثناءات) */}
          <Card as="section" aria-label={t('console.schedules.week')} className="overflow-x-auto">
            <div className="grid min-w-[52rem] grid-cols-7 divide-x divide-border rtl:divide-x-reverse">
              {days.map((day) => (
                <div key={day} className="flex min-h-48 flex-col gap-2 p-2">
                  <p
                    className={cn(
                      'text-center text-label font-bold',
                      day === today ? 'text-primary' : 'text-text-secondary',
                    )}
                  >
                    {day === today ? t('console.schedules.today') : dayLabel(day)}
                  </p>
                  {week
                    .data!.filter((w) => w.day === day)
                    .sort((a, b) => a.at.localeCompare(b.at))
                    .map((w) => {
                      const s = schedules.data!.find((x) => x.id === w.schedule_id);
                      if (!s) return null;
                      // موقوف (بلا تاريخ، أو حتى تاريخ يشمل هذا اليوم) ولم تُولَّد له مهمة
                      const pausedHere =
                        !w.task_status &&
                        (s.paused || (s.paused_until !== null && w.day <= s.paused_until));
                      const state =
                        w.skipped_by || pausedHere
                          ? 'skipped'
                          : w.task_status
                            ? badgeFor(w.task_status as TaskStatus)
                            : 'planned';
                      return (
                        <button
                          key={`${w.schedule_id}-${w.occurrence_at}`}
                          type="button"
                          onClick={() => canManage.data && setEditing(s)}
                          title={
                            w.skipped_by
                              ? lt(exceptionName(w.skipped_by) ?? { ar: '—', en: '—' }, locale)
                              : undefined
                          }
                          className={cn(
                            'flex flex-col rounded-md border-s-4 px-2 py-1.5 text-start text-caption',
                            CHIP[state] ?? CHIP.planned,
                          )}
                        >
                          <span className="flex items-center gap-1 font-bold tabular-nums">
                            {w.skipped_by && <CalendarOff aria-hidden size={12} />}
                            <span dir="ltr">{w.at.slice(0, 5)}</span>
                          </span>
                          <span className="line-clamp-2">{titleOf(s)}</span>
                          <span className="text-text-secondary">
                            {w.skipped_by
                              ? lt(exceptionName(w.skipped_by) ?? { ar: '—', en: '—' }, locale)
                              : pausedHere
                                ? t('console.schedules.paused')
                                : w.task_status
                                  ? t(`status.${badgeFor(w.task_status as TaskStatus)}`)
                                  : t('console.schedules.planned')}
                          </span>
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          </Card>

          <Card
            as="section"
            aria-label={t('console.schedules.list')}
            className="divide-y divide-border"
          >
            {schedules.data.map((s) => {
              const paused = Boolean(s.paused || s.paused_until);
              return (
                <div key={s.id} className="flex flex-wrap items-center gap-4 p-4">
                  <Repeat
                    aria-hidden
                    size={22}
                    className={paused ? 'text-text-tertiary' : 'text-primary'}
                  />
                  <button
                    type="button"
                    disabled={!canManage.data}
                    onClick={() => setEditing(s)}
                    className="flex min-w-0 flex-1 flex-col text-start disabled:cursor-default"
                  >
                    <span className="text-body font-semibold">{titleOf(s)}</span>
                    <span className="text-label text-text-secondary">
                      {describe(s.rrule, s.times)} · {assignText(s)}
                    </span>
                    {s.calendar_ids.length > 0 && (
                      <span className="text-caption text-status-checking">
                        {s.calendar_ids
                          .map(
                            (id) =>
                              (calendars.data ?? []).find((c) => c.id === id)?.name as
                                LocalizedText | undefined,
                          )
                          .filter(Boolean)
                          .map((n) => lt(n!, locale))
                          .join(' · ')}
                      </span>
                    )}
                    {paused && (
                      <span className="text-caption font-semibold text-text-tertiary">
                        {s.paused_until
                          ? t('console.schedules.pausedUntilShort', {
                              date: fmt.date(`${s.paused_until}T09:00:00Z`),
                            })
                          : t('console.schedules.paused')}
                      </span>
                    )}
                  </button>
                  {canManage.data && (
                    <Button
                      size="console"
                      variant="secondary"
                      icon={paused ? Play : Pause}
                      disabled={busyId === s.id}
                      onClick={() => togglePause(s)}
                    >
                      {paused ? t('console.schedules.resume') : t('console.schedules.pause')}
                    </Button>
                  )}
                </div>
              );
            })}
          </Card>
        </>
      )}

      {editing && site && (
        <ScheduleEditor
          key={editing === 'new' ? 'new' : editing.id}
          site={site}
          schedule={editing === 'new' ? null : editing}
          templates={templateOptions}
          members={memberOptions}
          roles={roleOptions}
          shifts={shifts.data ?? []}
          calendars={calendars.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={reloadAll}
        />
      )}
    </>
  );
}
