'use client';

import type { Locale } from '@tick/i18n';
import { addDays, hijriRange, toHijri, type ExceptionAction } from '@tick/domain';
import {
  CalendarDays,
  CalendarPlus,
  Clock,
  Maximize2,
  Plus,
  Trash2,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextInput } from '@/components/ui/forms';
import { Card, InlineAlert, StateMessage } from '@/components/ui/primitives';
import { Illustration } from '@/components/illustrations';
import { lt, type LocalizedText } from '@/demo/types';
import { cn } from '@/lib/cn';
import { useFmt } from '@/lib/format';
import { riyadhToday, type CalendarRow } from '@/lib/scheduling';
import { supabaseBrowser } from '@/lib/supabase/client';

const KINDS = ['season', 'holiday', 'maintenance', 'custom'] as const;
type Kind = (typeof KINDS)[number];

/** يعرض التاريخ بالميلادي والهجري معاً */
function useDualDate() {
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const hijri = new Intl.DateTimeFormat(`${locale}-u-ca-islamic-umalqura`, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return (day: string) => ({
    greg: fmt.date(`${day}T09:00:00Z`),
    hijri: hijri.format(new Date(`${day}T00:00:00Z`)),
  });
}

/** التقويمات والاستثناءات: رمضان والحج والإجازات ونوافذ الصيانة، بالهجري والميلادي */
export function CalendarsTab({
  calendars,
  canManage,
  onChanged,
}: {
  calendars: CalendarRow[];
  canManage: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations('console.calendars');
  const locale = useLocale() as Locale;
  const dual = useDualDate();
  const [adding, setAdding] = useState(false);
  const [addingTo, setAddingTo] = useState<CalendarRow | null>(null);
  const [error, setError] = useState(false);

  async function removeException(id: string) {
    const { error: e } = await supabaseBrowser().from('calendar_exceptions').delete().eq('id', id);
    setError(Boolean(e));
    onChanged();
  }
  async function removeCalendar(id: string) {
    const { error: e } = await supabaseBrowser().from('calendars').delete().eq('id', id);
    setError(Boolean(e));
    onChanged();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-label text-text-secondary">{t('description')}</p>
        {canManage && (
          <Button size="console" icon={CalendarPlus} onClick={() => setAdding(true)}>
            {t('new')}
          </Button>
        )}
      </div>
      {error && <InlineAlert tone="danger" icon={TriangleAlert} title={t('deleteFailed')} />}
      {calendars.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-tasks" />}
          title={t('empty')}
          body={t('emptyBody')}
        />
      ) : (
        calendars.map((c) => (
          <Card
            key={c.id}
            as="section"
            aria-label={lt(c.name as LocalizedText, locale)}
            className="flex flex-col divide-y divide-border"
          >
            <header className="flex flex-wrap items-center gap-3 p-4">
              <CalendarDays aria-hidden size={22} className="text-primary" />
              <h3 className="text-card-title font-bold">{lt(c.name as LocalizedText, locale)}</h3>
              <span className="rounded-full bg-bg px-2.5 py-1 text-caption font-semibold text-text-secondary">
                {t(`kind.${c.kind as Kind}`)}
              </span>
              {canManage && (
                <span className="ms-auto flex gap-2">
                  <Button
                    size="compact"
                    variant="secondary"
                    icon={Plus}
                    onClick={() => setAddingTo(c)}
                  >
                    {t('addException')}
                  </Button>
                  <Button
                    size="compact"
                    variant="ghost"
                    icon={Trash2}
                    aria-label={t('deleteCalendar')}
                    onClick={() => removeCalendar(c.id)}
                  />
                </span>
              )}
            </header>
            {c.calendar_exceptions.length === 0 ? (
              <p className="p-4 text-label text-text-secondary">{t('noExceptions')}</p>
            ) : (
              [...c.calendar_exceptions]
                .sort((a, b) => a.starts_on.localeCompare(b.starts_on))
                .map((e) => {
                  const from = dual(e.starts_on);
                  const to = dual(e.ends_on);
                  const Icon =
                    e.action === 'skip' ? Undo2 : e.action === 'retime' ? Clock : Maximize2;
                  return (
                    <div key={e.id} className="flex flex-wrap items-center gap-3 p-4">
                      <Icon
                        aria-hidden
                        size={20}
                        className={
                          e.action === 'skip' ? 'text-status-blocked' : 'text-status-checking'
                        }
                      />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="text-body font-semibold">
                          {lt(e.name as LocalizedText, locale)}
                        </span>
                        <span className="text-label text-text-secondary">
                          {e.starts_on === e.ends_on
                            ? from.greg
                            : t('range', { from: from.greg, to: to.greg })}
                          {' · '}
                          {e.starts_on === e.ends_on
                            ? from.hijri
                            : t('range', { from: from.hijri, to: to.hijri })}
                        </span>
                        <span className="text-caption text-text-secondary">
                          {e.action === 'skip' &&
                            (e.from_time
                              ? t('effect.skipWindow', {
                                  from: e.from_time.slice(0, 5),
                                  to: e.to_time!.slice(0, 5),
                                })
                              : t('effect.skip'))}
                          {e.action === 'retime' &&
                            t('effect.retime', {
                              times: (e.times ?? []).map((x) => x.slice(0, 5)).join('، '),
                            })}
                          {e.action === 'resize' &&
                            t('effect.resize', { factor: Number(e.size_factor) })}
                        </span>
                      </div>
                      {canManage && (
                        <Button
                          size="compact"
                          variant="ghost"
                          icon={Trash2}
                          aria-label={t('deleteException')}
                          onClick={() => removeException(e.id)}
                        />
                      )}
                    </div>
                  );
                })
            )}
          </Card>
        ))
      )}
      {adding && <CalendarDialog onClose={() => setAdding(false)} onSaved={onChanged} />}
      {addingTo && (
        <ExceptionDialog
          calendar={addingTo}
          onClose={() => setAddingTo(null)}
          onSaved={onChanged}
        />
      )}
    </div>
  );
}

function CalendarDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('console.calendars');
  const tc = useTranslations('console.common');
  const { session } = useSession();
  const [name, setName] = useState({ ar: '', en: '' });
  const [kind, setKind] = useState<Kind>('season');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save() {
    setBusy(true);
    const { error } = await supabaseBrowser()
      .from('calendars')
      .insert({ company_id: session!.company!.id, name: name.en ? name : { ar: name.ar }, kind });
    setBusy(false);
    if (error) setFailed(true);
    else {
      onSaved();
      onClose();
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('new')}
      closeLabel={tc('cancel')}
      footer={
        <Button size="console" fullWidth disabled={!name.ar.trim() || busy} onClick={save}>
          {tc('save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="cal-ar" label={t('nameAr')}>
          <TextInput
            id="cal-ar"
            value={name.ar}
            placeholder={t('nameExample')}
            onChange={(e) => setName({ ...name, ar: e.target.value })}
          />
        </Field>
        <Field htmlFor="cal-en" label={t('nameEn')}>
          <TextInput
            id="cal-en"
            dir="ltr"
            value={name.en}
            onChange={(e) => setName({ ...name, en: e.target.value })}
          />
        </Field>
        <ChipGroup<Kind>
          label={t('kindLabel')}
          value={[kind]}
          onChange={([v]) => v && setKind(v)}
          options={KINDS.map((k) => ({ value: k, label: t(`kind.${k}`) }))}
        />
        {failed && <InlineAlert tone="danger" icon={TriangleAlert} title={t('saveFailed')} />}
      </div>
    </Dialog>
  );
}

const HIJRI_MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function ExceptionDialog({
  calendar,
  onClose,
  onSaved,
}: {
  calendar: CalendarRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('console.calendars');
  const tc = useTranslations('console.common');
  const locale = useLocale() as Locale;
  const dual = useDualDate();
  const today = riyadhToday();
  const currentHijri = toHijri(today);
  const [name, setName] = useState({ ar: '', en: '' });
  const [mode, setMode] = useState<'gregorian' | 'hijri'>('hijri');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [hYear, setHYear] = useState(currentHijri.year);
  const [hMonth, setHMonth] = useState(9);
  const [hFrom, setHFrom] = useState(1);
  const [hTo, setHTo] = useState<number | ''>('');
  const [years, setYears] = useState(3);
  const [action, setAction] = useState<ExceptionAction>('skip');
  const [windowOn, setWindowOn] = useState(false);
  const [winFrom, setWinFrom] = useState('01:00');
  const [winTo, setWinTo] = useState('04:00');
  const [times, setTimes] = useState(['17:30']);
  const [factor, setFactor] = useState('1.5');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const monthName = (m: number) =>
    new Intl.DateTimeFormat(`${locale}-u-ca-islamic-umalqura`, {
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${hijriRange(1448, m)?.startsOn ?? '2026-06-16'}T00:00:00Z`));

  // نطاقات ميلادية: هجري يتكرر سنوات، أو ميلادي واحد
  const ranges =
    mode === 'gregorian'
      ? from && to && to >= from
        ? [{ startsOn: from, endsOn: to, hijri: null as null | Record<string, number> }]
        : []
      : Array.from({ length: years }, (_, i) => {
          const r = hijriRange(hYear + i, hMonth, hFrom, hTo === '' ? undefined : hTo);
          return r
            ? {
                ...r,
                hijri: { year: hYear + i, month: hMonth, from: hFrom, to: hTo === '' ? 0 : hTo },
              }
            : null;
        }).filter((x): x is NonNullable<typeof x> => x !== null && x.endsOn >= addDays(today, -1));
  const valid =
    name.ar.trim() &&
    ranges.length > 0 &&
    (action !== 'retime' || times.length > 0) &&
    (action !== 'resize' || Number(factor) > 0) &&
    (!windowOn || winFrom < winTo);

  async function save() {
    setBusy(true);
    const rows = ranges.map((r) => ({
      company_id: calendar.company_id,
      calendar_id: calendar.id,
      name: name.en ? name : { ar: name.ar },
      starts_on: r.startsOn,
      ends_on: r.endsOn,
      action,
      from_time: action === 'skip' && windowOn ? winFrom : null,
      to_time: action === 'skip' && windowOn ? winTo : null,
      times: action === 'retime' ? times : null,
      size_factor: action === 'resize' ? Number(factor) : null,
      hijri: r.hijri,
    }));
    const { error } = await supabaseBrowser().from('calendar_exceptions').insert(rows);
    setBusy(false);
    if (error) setFailed(true);
    else {
      onSaved();
      onClose();
    }
  }

  const selectClass = 'min-h-touch-console rounded-lg border border-border-input bg-surface px-3';

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={t('addExceptionTo', { name: lt(calendar.name as LocalizedText, locale) })}
      closeLabel={tc('cancel')}
      footer={
        <Button size="console" fullWidth disabled={!valid || busy} onClick={save}>
          {ranges.length > 1 ? t('saveN', { n: ranges.length }) : tc('save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="ex-ar" label={t('nameAr')}>
          <TextInput
            id="ex-ar"
            value={name.ar}
            placeholder={t('exceptionExample')}
            onChange={(e) => setName({ ...name, ar: e.target.value })}
          />
        </Field>
        <Field htmlFor="ex-en" label={t('nameEn')}>
          <TextInput
            id="ex-en"
            dir="ltr"
            value={name.en}
            onChange={(e) => setName({ ...name, en: e.target.value })}
          />
        </Field>

        <ChipGroup<'hijri' | 'gregorian'>
          label={t('dateMode')}
          value={[mode]}
          onChange={([v]) => v && setMode(v)}
          options={[
            { value: 'hijri', label: t('hijri') },
            { value: 'gregorian', label: t('gregorian') },
          ]}
        />
        {mode === 'gregorian' ? (
          <div className="grid grid-cols-2 gap-4">
            <Field htmlFor="ex-from" label={t('from')}>
              <TextInput
                id="ex-from"
                type="date"
                lang="en"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </Field>
            <Field htmlFor="ex-to" label={t('to')}>
              <TextInput
                id="ex-to"
                type="date"
                lang="en"
                min={from}
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </Field>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-4">
              <Field htmlFor="h-month" label={t('hijriMonth')}>
                <select
                  id="h-month"
                  value={hMonth}
                  onChange={(e) => setHMonth(Number(e.target.value))}
                  className={selectClass}
                >
                  {HIJRI_MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {monthName(m)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field htmlFor="h-year" label={t('hijriYear')}>
                <TextInput
                  id="h-year"
                  type="number"
                  lang="en"
                  min={currentHijri.year - 1}
                  max={currentHijri.year + 10}
                  value={hYear}
                  onChange={(e) => setHYear(Number(e.target.value))}
                />
              </Field>
              <Field htmlFor="h-from" label={t('fromDay')}>
                <TextInput
                  id="h-from"
                  type="number"
                  min={1}
                  max={30}
                  value={hFrom}
                  onChange={(e) => setHFrom(Number(e.target.value))}
                />
              </Field>
              <Field htmlFor="h-to" label={t('toDay')} hint={t('toDayHint')}>
                <TextInput
                  id="h-to"
                  type="number"
                  min={hFrom}
                  max={30}
                  value={hTo}
                  onChange={(e) => setHTo(e.target.value === '' ? '' : Number(e.target.value))}
                />
              </Field>
            </div>
            <Field htmlFor="h-years" label={t('repeatYears')} hint={t('repeatYearsHint')}>
              <TextInput
                id="h-years"
                type="number"
                min={1}
                max={5}
                value={years}
                onChange={(e) => setYears(Math.min(5, Math.max(1, Number(e.target.value))))}
                className="w-24"
              />
            </Field>
          </div>
        )}
        {ranges.length > 0 && (
          <ul
            className="flex flex-col gap-1 rounded-lg bg-bg p-3 text-label"
            aria-label={t('resulting')}
          >
            {ranges.map((r) => (
              <li key={r.startsOn}>
                {t('range', { from: dual(r.startsOn).greg, to: dual(r.endsOn).greg })}
                <span className="text-text-secondary">
                  {' '}
                  · {t('range', { from: dual(r.startsOn).hijri, to: dual(r.endsOn).hijri })}
                </span>
              </li>
            ))}
          </ul>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-label font-semibold">{t('effectLabel')}</legend>
          {(['skip', 'retime', 'resize'] as ExceptionAction[]).map((a) => (
            <div
              key={a}
              className={cn(
                'flex flex-col gap-2 rounded-lg border p-3',
                action === a ? 'border-primary bg-primary-subtle' : 'border-border',
              )}
            >
              <label className="flex cursor-pointer items-start gap-3">
                <input
                  type="radio"
                  name="action"
                  checked={action === a}
                  onChange={() => setAction(a)}
                  className="mt-1 size-4 accent-primary"
                />
                <span className="flex flex-col">
                  <span className="text-label font-semibold">{t(`action.${a}`)}</span>
                  <span className="text-caption text-text-secondary">{t(`actionHint.${a}`)}</span>
                </span>
              </label>
              {action === a && a === 'skip' && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-label">
                    <input
                      type="checkbox"
                      checked={windowOn}
                      onChange={(e) => setWindowOn(e.target.checked)}
                      className="size-4 accent-primary"
                    />
                    {t('timeWindow')}
                  </label>
                  {windowOn && (
                    <>
                      <TextInput
                        type="time"
                        lang="en"
                        aria-label={t('from')}
                        value={winFrom}
                        onChange={(e) => setWinFrom(e.target.value)}
                        className="w-32"
                      />
                      <TextInput
                        type="time"
                        lang="en"
                        aria-label={t('to')}
                        value={winTo}
                        onChange={(e) => setWinTo(e.target.value)}
                        className="w-32"
                      />
                    </>
                  )}
                </div>
              )}
              {action === a && a === 'retime' && (
                <div className="flex flex-wrap items-center gap-2">
                  {times.map((x, i) => (
                    <span key={i} className="flex items-center gap-1">
                      <TextInput
                        type="time"
                        lang="en"
                        aria-label={t('newTime')}
                        value={x}
                        onChange={(e) =>
                          setTimes(times.map((y, j) => (j === i ? e.target.value : y)))
                        }
                        className="w-32"
                      />
                      {times.length > 1 && (
                        <Button
                          size="compact"
                          variant="ghost"
                          icon={Trash2}
                          aria-label={t('removeTime')}
                          onClick={() => setTimes(times.filter((_, j) => j !== i))}
                        />
                      )}
                    </span>
                  ))}
                  <Button
                    size="compact"
                    variant="tertiary"
                    icon={Plus}
                    onClick={() => setTimes([...times, '20:00'])}
                  >
                    {t('addTime')}
                  </Button>
                </div>
              )}
              {action === a && a === 'resize' && (
                <Field htmlFor="factor" label={t('factor')} hint={t('factorHint')}>
                  <TextInput
                    id="factor"
                    type="number"
                    step="0.1"
                    min={0.1}
                    value={factor}
                    onChange={(e) => setFactor(e.target.value)}
                    className="w-28"
                  />
                </Field>
              )}
            </div>
          ))}
        </fieldset>
        {failed && <InlineAlert tone="danger" icon={TriangleAlert} title={t('saveFailed')} />}
      </div>
    </Dialog>
  );
}
