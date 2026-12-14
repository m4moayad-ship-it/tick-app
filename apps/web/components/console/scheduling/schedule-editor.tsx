'use client';

import type { Locale } from '@tick/i18n';
import {
  buildRrule,
  occurrenceDays,
  parseRrule,
  scheduleSlots,
  WEEKDAYS,
  type Freq,
  type Recurrence,
} from '@tick/domain';
import { Archive, CalendarOff, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { SidePanel } from '@/components/console/side-panel';
import { Button } from '@/components/ui/button';
import { ChipGroup, Field, Switch, TextInput } from '@/components/ui/forms';
import { InlineAlert } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import {
  exceptionsFor,
  riyadhToday,
  useRecurrenceText,
  type CalendarRow,
  type Schedule,
  type Shift,
} from '@/lib/scheduling';
import { rpc, type TaskError } from '@/lib/tasks';

export interface TemplateOption {
  id: string;
  name: LocalizedText;
  defaultSize: number;
  sizeUnit: LocalizedText | null;
}
export interface MemberOption {
  user_id: string;
  name: string;
  role_id: string;
}
export interface RoleOption {
  id: string;
  name: LocalizedText;
}

type Mode = 'person' | 'group' | 'shift' | 'rotation';
type MonthlyBy = 'day' | 'last' | 'nth';

interface Draft {
  template: string;
  freq: Freq;
  interval: number;
  days: string[];
  monthlyBy: MonthlyBy;
  monthDay: number;
  nth: number;
  nthDay: string;
  startsOn: string;
  until: string;
  times: string[];
  size: string;
  priority: 'normal' | 'high' | 'urgent';
  mode: Mode;
  assignee: string;
  role: string;
  shift: string;
  calendars: string[];
  paused: boolean;
  pausedUntil: string;
}

function draftOf(s: Schedule | null, defaults: { template: string }): Draft {
  const today = riyadhToday();
  const r: Recurrence = (s && parseRrule(s.rrule)) || {
    freq: 'WEEKLY',
    interval: 1,
    byDay: ['SU', 'MO', 'TU', 'WE', 'TH'],
  };
  const ordinal = r.byDay?.find((d) => d.length > 2);
  return {
    template: s?.template_id ?? defaults.template,
    freq: r.freq,
    interval: r.interval,
    days: (r.byDay ?? []).filter((d) => d.length === 2),
    monthlyBy: ordinal ? 'nth' : r.byMonthDay?.[0] === -1 ? 'last' : 'day',
    monthDay:
      r.byMonthDay?.[0] && r.byMonthDay[0] > 0
        ? r.byMonthDay[0]
        : Number((s?.starts_on ?? today).slice(8, 10)),
    nth: ordinal ? Number(ordinal.slice(0, -2)) : 1,
    nthDay: ordinal ? ordinal.slice(-2) : 'FR',
    startsOn: s?.starts_on ?? today,
    until: r.until ?? '',
    times: (s?.times ?? ['08:00']).map((x) => x.slice(0, 5)),
    size: s?.size != null ? String(s.size) : '',
    priority: (s?.priority as Draft['priority']) ?? 'normal',
    mode: (s?.assignment as Mode) ?? 'person',
    assignee: s?.assignee_id ?? '',
    role: s?.assignee_role_id ?? '',
    shift: s?.shift_id ?? '',
    calendars: s?.calendar_ids ?? [],
    paused: Boolean(s?.paused || s?.paused_until),
    pausedUntil: s?.paused_until ?? '',
  };
}

function ruleOf(d: Draft): Recurrence {
  const r: Recurrence = { freq: d.freq, interval: Math.max(1, Math.round(d.interval) || 1) };
  if (d.freq === 'WEEKLY') r.byDay = WEEKDAYS.filter((w) => d.days.includes(w));
  if (d.freq === 'MONTHLY') {
    if (d.monthlyBy === 'day') r.byMonthDay = [Math.min(31, Math.max(1, d.monthDay))];
    if (d.monthlyBy === 'last') r.byMonthDay = [-1];
    if (d.monthlyBy === 'nth') r.byDay = [`${d.nth}${d.nthDay}`];
  }
  if (d.until) r.until = d.until;
  return r;
}

/** محرر الجدول (البرومبت §10.8.4): التكرار، الأوقات، الإسناد، التقاويم، ومعاينة الأسبوعين القادمين قبل الحفظ */
export function ScheduleEditor({
  site,
  schedule,
  templates,
  members,
  roles,
  shifts,
  calendars,
  onClose,
  onSaved,
}: {
  site: string;
  schedule: Schedule | null;
  templates: TemplateOption[];
  members: MemberOption[];
  roles: RoleOption[];
  shifts: Shift[];
  calendars: CalendarRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const describe = useRecurrenceText();
  const [d, setD] = useState<Draft>(() => draftOf(schedule, { template: templates[0]?.id ?? '' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TaskError | null>(null);
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const tpl = templates.find((x) => x.id === d.template);
  const rule = ruleOf(d);
  const rrule = buildRrule(rule);
  const weekday = (code: string, style: 'short' | 'long' = 'short') =>
    new Intl.DateTimeFormat(locale, { weekday: style, timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 10, 15 + WEEKDAYS.indexOf(code as never))),
    );
  const size = Number(d.size) > 0 ? Number(d.size) : (tpl?.defaultSize ?? 1);
  const exceptions = exceptionsFor(calendars, d.calendars);
  const today = riyadhToday();
  const preview = occurrenceDays(rule, d.startsOn, today, 14)
    .slice(0, 8)
    .map((day) => ({
      day,
      slots:
        d.paused && (!d.pausedUntil || day <= d.pausedUntil)
          ? []
          : scheduleSlots(d.times, size, exceptions, day),
    }));
  const exceptionName = (id: string) =>
    calendars.flatMap((c) => c.calendar_exceptions).find((e) => e.id === id)?.name as
      LocalizedText | undefined;
  const target = d.mode === 'person' ? d.assignee : d.mode === 'group' ? d.role : d.shift;
  const valid =
    Boolean(d.template && target && d.times.length && d.startsOn) &&
    (d.freq !== 'WEEKLY' || d.days.length > 0);

  async function save() {
    setBusy(true);
    setError(null);
    const res = await rpc<string>('schedule_save', {
      p_id: schedule?.id ?? null,
      p_site: site,
      p_template: d.template,
      p_rrule: rrule,
      p_starts_on: d.startsOn,
      p_times: d.times,
      p_assignment: d.mode,
      p_size: d.size ? Number(d.size) : null,
      p_assignee: d.mode === 'person' ? d.assignee : null,
      p_role: d.mode === 'group' ? d.role : null,
      p_shift: d.mode === 'shift' || d.mode === 'rotation' ? d.shift : null,
      p_calendars: d.calendars,
      p_priority: d.priority,
    });
    if (!res.error) {
      const wasPaused = Boolean(schedule?.paused || schedule?.paused_until);
      if (
        d.paused !== wasPaused ||
        (d.paused && d.pausedUntil !== (schedule?.paused_until ?? ''))
      ) {
        const p = await rpc('schedule_set_paused', {
          p_id: res.data,
          p_paused: d.paused,
          p_until: d.paused && d.pausedUntil ? d.pausedUntil : null,
        });
        if (p.error) {
          setError(p.error.code);
          setBusy(false);
          return;
        }
      }
      onSaved();
      onClose();
    } else setError(res.error.code);
    setBusy(false);
  }

  async function archive() {
    if (!schedule) return;
    setBusy(true);
    const res = await rpc('schedule_archive', { p_id: schedule.id });
    setBusy(false);
    if (res.error) setError(res.error.code);
    else {
      onSaved();
      onClose();
    }
  }

  const selectClass =
    'min-h-touch-console w-full rounded-lg border border-border-input bg-surface px-3';

  return (
    <SidePanel
      open
      onClose={onClose}
      title={
        schedule
          ? lt(
              (schedule.title as LocalizedText | null) ?? tpl?.name ?? { ar: '—', en: '—' },
              locale,
            )
          : t('console.schedules.new')
      }
      subtitle={
        <span className="text-label font-semibold text-primary">{describe(rrule, d.times)}</span>
      }
    >
      <div className="flex flex-col gap-5">
        <Field htmlFor="tpl" label={t('console.nav.templates')}>
          <select
            id="tpl"
            value={d.template}
            onChange={(e) => set({ template: e.target.value })}
            className={selectClass}
          >
            {templates.map((x) => (
              <option key={x.id} value={x.id}>
                {lt(x.name, locale)}
              </option>
            ))}
          </select>
        </Field>

        <fieldset className="flex flex-col gap-3">
          <legend className="pb-2 text-label font-semibold">{t('console.schedules.repeat')}</legend>
          <ChipGroup<Freq>
            label={t('console.schedules.repeat')}
            value={[d.freq]}
            onChange={([v]) => v && set({ freq: v })}
            options={(['DAILY', 'WEEKLY', 'MONTHLY'] as Freq[]).map((f) => ({
              value: f,
              label: t(`console.schedules.freq.${f}`),
            }))}
          />
          <div className="flex items-center gap-3">
            <label htmlFor="interval" className="text-label text-text-secondary">
              {t('console.schedules.every')}
            </label>
            <TextInput
              id="interval"
              type="number"
              min={1}
              max={366}
              value={d.interval}
              onChange={(e) => set({ interval: Number(e.target.value) })}
              className="w-24"
            />
            <span className="text-label text-text-secondary">
              {t(`console.schedules.unit.${d.freq}`, { n: d.interval })}
            </span>
          </div>
          {d.freq === 'WEEKLY' && (
            <ChipGroup<string>
              multiple
              label={t('console.schedules.repeat')}
              value={d.days}
              onChange={(v) => set({ days: v })}
              options={WEEKDAYS.map((w) => ({ value: w, label: weekday(w) }))}
            />
          )}
          {d.freq === 'MONTHLY' && (
            <div className="flex flex-col gap-2">
              {(['day', 'last', 'nth'] as MonthlyBy[]).map((m) => (
                <label key={m} className="flex min-h-touch-console items-center gap-3">
                  <input
                    type="radio"
                    name="monthly"
                    checked={d.monthlyBy === m}
                    onChange={() => set({ monthlyBy: m })}
                    className="size-4 accent-primary"
                  />
                  {m === 'day' && (
                    <span className="flex items-center gap-2 text-label">
                      {t('console.schedules.onDay')}
                      <TextInput
                        type="number"
                        min={1}
                        max={31}
                        value={d.monthDay}
                        onChange={(e) =>
                          set({ monthDay: Number(e.target.value), monthlyBy: 'day' })
                        }
                        className="w-20"
                        aria-label={t('console.schedules.onDay')}
                      />
                    </span>
                  )}
                  {m === 'last' && (
                    <span className="text-label">{t('console.schedules.lastDay')}</span>
                  )}
                  {m === 'nth' && (
                    <span className="flex flex-wrap items-center gap-2 text-label">
                      <select
                        value={d.nth}
                        onChange={(e) => set({ nth: Number(e.target.value), monthlyBy: 'nth' })}
                        className={cn(selectClass, 'w-auto')}
                        aria-label={t('console.schedules.nthLabel')}
                      >
                        {[1, 2, 3, 4, -1].map((n) => (
                          <option key={n} value={n}>
                            {t(`console.schedules.rule.nth.${String(n) as '1' | '-1'}`)}
                          </option>
                        ))}
                      </select>
                      <select
                        value={d.nthDay}
                        onChange={(e) => set({ nthDay: e.target.value, monthlyBy: 'nth' })}
                        className={cn(selectClass, 'w-auto')}
                        aria-label={t('console.schedules.weekday')}
                      >
                        {WEEKDAYS.map((w) => (
                          <option key={w} value={w}>
                            {weekday(w, 'long')}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <Field htmlFor="from" label={t('console.schedules.startsOn')}>
              <TextInput
                id="from"
                type="date"
                lang="en"
                value={d.startsOn}
                onChange={(e) => set({ startsOn: e.target.value })}
              />
            </Field>
            <Field
              htmlFor="until"
              label={t('console.schedules.until')}
              hint={t('console.schedules.untilHint')}
            >
              <TextInput
                id="until"
                type="date"
                lang="en"
                min={d.startsOn}
                value={d.until}
                onChange={(e) => set({ until: e.target.value })}
              />
            </Field>
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-label font-semibold">{t('console.schedules.times')}</legend>
          {d.times.map((x, i) => (
            <div key={i} className="flex items-center gap-2">
              <TextInput
                type="time"
                lang="en"
                value={x}
                aria-label={t('console.schedules.time')}
                onChange={(e) =>
                  set({ times: d.times.map((y, j) => (j === i ? e.target.value : y)) })
                }
                className="w-40"
              />
              {d.times.length > 1 && (
                <Button
                  size="compact"
                  variant="ghost"
                  icon={Trash2}
                  aria-label={t('console.schedules.removeTime')}
                  onClick={() => set({ times: d.times.filter((_, j) => j !== i) })}
                />
              )}
            </div>
          ))}
          {d.times.length < 24 && (
            <Button
              size="compact"
              variant="tertiary"
              icon={Plus}
              className="self-start"
              onClick={() => set({ times: [...d.times, '12:00'] })}
            >
              {t('console.schedules.addTime')}
            </Button>
          )}
        </fieldset>

        <div className="grid grid-cols-2 gap-4">
          <Field
            htmlFor="size"
            label={t('console.panel.size')}
            hint={
              tpl
                ? t('console.schedules.sizeHint', {
                    size: tpl.defaultSize,
                    unit: tpl.sizeUnit ? lt(tpl.sizeUnit, locale) : '',
                  })
                : undefined
            }
          >
            <TextInput
              id="size"
              type="number"
              min={0}
              step="any"
              placeholder={String(tpl?.defaultSize ?? '')}
              value={d.size}
              onChange={(e) => set({ size: e.target.value })}
            />
          </Field>
          <Field htmlFor="prio" label={t('console.schedules.priority')}>
            <select
              id="prio"
              value={d.priority}
              onChange={(e) => set({ priority: e.target.value as Draft['priority'] })}
              className={selectClass}
            >
              {(['normal', 'high', 'urgent'] as const).map((p) => (
                <option key={p} value={p}>
                  {t(`priority.${p}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-label font-semibold">
            {t('console.schedules.assignmentLabel')}
          </legend>
          {(['person', 'group', 'shift', 'rotation'] as Mode[]).map((m) => (
            <div
              key={m}
              className={cn(
                'flex flex-col gap-2 rounded-lg border p-3',
                d.mode === m ? 'border-primary bg-primary-subtle' : 'border-border',
              )}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="assign"
                  checked={d.mode === m}
                  onChange={() => set({ mode: m })}
                  className="mt-1 size-4 accent-primary"
                />
                <span className="flex flex-col">
                  <span className="text-label font-semibold">
                    {t(`console.schedules.assignment.${m}`)}
                  </span>
                  <span className="text-caption text-text-secondary">
                    {t(`console.schedules.assignmentHint.${m}`)}
                  </span>
                </span>
              </label>
              {d.mode === m && m === 'person' && (
                <select
                  value={d.assignee}
                  onChange={(e) => set({ assignee: e.target.value })}
                  className={selectClass}
                  aria-label={t('console.schedules.assignment.person')}
                >
                  <option value="">{t('console.schedules.choose')}</option>
                  {members.map((x) => (
                    <option key={x.user_id} value={x.user_id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              )}
              {d.mode === m && m === 'group' && (
                <select
                  value={d.role}
                  onChange={(e) => set({ role: e.target.value })}
                  className={selectClass}
                  aria-label={t('console.schedules.assignment.group')}
                >
                  <option value="">{t('console.schedules.choose')}</option>
                  {roles.map((x) => (
                    <option key={x.id} value={x.id}>
                      {lt(x.name, locale)}
                    </option>
                  ))}
                </select>
              )}
              {d.mode === m &&
                (m === 'shift' || m === 'rotation') &&
                (shifts.length === 0 ? (
                  <p className="text-caption text-status-checking">
                    {t('console.schedules.noShifts')}
                  </p>
                ) : (
                  <select
                    value={d.shift}
                    onChange={(e) => set({ shift: e.target.value })}
                    className={selectClass}
                    aria-label={t('console.schedules.shift')}
                  >
                    <option value="">{t('console.schedules.choose')}</option>
                    {shifts.map((x) => (
                      <option key={x.id} value={x.id}>
                        {lt(x.name as LocalizedText, locale)} · {x.starts.slice(0, 5)}–
                        {x.ends.slice(0, 5)}
                      </option>
                    ))}
                  </select>
                ))}
            </div>
          ))}
        </fieldset>

        {calendars.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="pb-1 text-label font-semibold">
              {t('console.schedules.calendars')}
            </legend>
            <p className="text-caption text-text-secondary">
              {t('console.schedules.calendarsHint')}
            </p>
            <ChipGroup<string>
              multiple
              label={t('console.schedules.calendars')}
              value={d.calendars}
              onChange={(v) => set({ calendars: v })}
              options={calendars.map((c) => ({
                value: c.id,
                label: lt(c.name as LocalizedText, locale),
              }))}
            />
          </fieldset>
        )}

        <div className="flex flex-col gap-2">
          <Switch
            checked={d.paused}
            onChange={(v) => set({ paused: v })}
            label={t('console.schedules.pause')}
            description={t('console.schedules.pauseHint')}
          />
          {d.paused && (
            <Field
              htmlFor="pu"
              label={t('console.schedules.pausedUntil')}
              hint={t('console.schedules.pausedUntilHint')}
            >
              <TextInput
                id="pu"
                type="date"
                lang="en"
                min={today}
                value={d.pausedUntil}
                onChange={(e) => set({ pausedUntil: e.target.value })}
                className="w-48"
              />
            </Field>
          )}
        </div>

        <section
          aria-label={t('console.schedules.preview')}
          className="flex flex-col gap-2 rounded-lg border border-border bg-bg p-3"
        >
          <h3 className="text-label font-semibold">{t('console.schedules.preview')}</h3>
          {preview.length === 0 ? (
            <p className="text-caption text-text-secondary">
              {t('console.schedules.previewEmpty')}
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {preview.map((p) => (
                <li key={p.day} className="flex flex-wrap items-baseline gap-x-3 text-label">
                  <span className="w-36 shrink-0 font-semibold">
                    {fmt.date(`${p.day}T09:00:00Z`)}
                  </span>
                  {p.slots.length === 0 && (
                    <span className="text-text-tertiary">{t('console.schedules.paused')}</span>
                  )}
                  {p.slots.map((s) =>
                    s.skippedBy ? (
                      <span
                        key={s.at}
                        className="inline-flex items-center gap-1 text-text-tertiary line-through"
                      >
                        <CalendarOff aria-hidden size={14} className="no-underline" />
                        <span dir="ltr">{s.at}</span> ·{' '}
                        {lt(exceptionName(s.skippedBy) ?? { ar: '—', en: '—' }, locale)}
                      </span>
                    ) : (
                      <span key={s.at} className="tabular-nums">
                        <span dir="ltr">{s.at}</span> · {fmt.number(s.size)}
                        {s.size !== size && (
                          <span className="ms-1 text-caption text-status-checking">
                            ({t('console.schedules.adjusted')})
                          </span>
                        )}
                      </span>
                    ),
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {error && (
          <InlineAlert tone="danger" icon={TriangleAlert} title={t(`run.errors.${error}`)} />
        )}
        <div className="flex flex-wrap gap-3">
          <Button size="console" className="flex-1" disabled={!valid || busy} onClick={save}>
            {t('console.common.save')}
          </Button>
          {schedule && (
            <Button
              size="console"
              variant="secondary"
              icon={Archive}
              disabled={busy}
              onClick={archive}
            >
              {t('console.schedules.archive')}
            </Button>
          )}
        </div>
      </div>
    </SidePanel>
  );
}
