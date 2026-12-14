'use client';

import type { Tables } from '@tick/db-types';
import type { Locale } from '@tick/i18n';
import { Clock3, Pencil, Trash2, TriangleAlert, UserCheck, Users } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ChipGroup, Field, TextInput } from '@/components/ui/forms';
import { Avatar, Card, InlineAlert, StateMessage } from '@/components/ui/primitives';
import { Illustration } from '@/components/illustrations';
import { lt, type LocalizedText } from '@/demo/types';
import { useFmt } from '@/lib/format';
import type { Shift } from '@/lib/scheduling';
import { supabaseBrowser } from '@/lib/supabase/client';
import type { MemberOption } from './schedule-editor';

const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** المناوبات: من يعمل متى. "حسب المناوبة" و"التناوب العادل" يختاران من الحاضرين فيها */
export function ShiftsTab({
  site,
  companyId,
  shifts,
  members,
  present,
  canManage,
  onChanged,
}: {
  site: string;
  companyId: string;
  shifts: Shift[];
  members: MemberOption[];
  present: Set<string>;
  canManage: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations('console.shifts');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const [editing, setEditing] = useState<Shift | 'new' | null>(null);
  const [error, setError] = useState(false);
  const name = (id: string) => members.find((m) => m.user_id === id)?.name ?? '—';
  const dayShort = (d: number) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 10, 15 + d)),
    );
  const time = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return fmt.time(new Date(Date.UTC(2026, 0, 1, (h ?? 0) - 3, m ?? 0)).toISOString());
  };

  async function remove(id: string) {
    const { error: e } = await supabaseBrowser().from('shifts').delete().eq('id', id);
    setError(Boolean(e));
    onChanged();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-label text-text-secondary">{t('description')}</p>
        {canManage && (
          <Button size="console" icon={Clock3} onClick={() => setEditing('new')}>
            {t('new')}
          </Button>
        )}
      </div>
      {error && <InlineAlert tone="danger" icon={TriangleAlert} title={t('deleteFailed')} />}
      {shifts.length === 0 ? (
        <StateMessage
          illustration={<Illustration name="empty-tasks" />}
          title={t('empty')}
          body={t('emptyBody')}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {shifts.map((s) => {
            const here = s.shift_members.filter((m) => present.has(m.user_id));
            return (
              <Card
                key={s.id}
                as="section"
                aria-label={lt(s.name as LocalizedText, locale)}
                className="flex flex-col gap-3 p-4"
              >
                <header className="flex items-start gap-3">
                  <Clock3 aria-hidden size={22} className="mt-0.5 text-primary" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <h3 className="text-card-title font-bold">
                      {lt(s.name as LocalizedText, locale)}
                    </h3>
                    <span className="text-label text-text-secondary tabular-nums">
                      {time(s.starts)} – {time(s.ends)} ·{' '}
                      {s.days.length === 7 ? t('everyDay') : s.days.map(dayShort).join('، ')}
                    </span>
                  </div>
                  {canManage && (
                    <span className="flex gap-1">
                      <Button
                        size="compact"
                        variant="ghost"
                        icon={Pencil}
                        aria-label={t('edit')}
                        onClick={() => setEditing(s)}
                      />
                      <Button
                        size="compact"
                        variant="ghost"
                        icon={Trash2}
                        aria-label={t('delete')}
                        onClick={() => remove(s.id)}
                      />
                    </span>
                  )}
                </header>
                <p className="flex items-center gap-2 text-label font-semibold">
                  <UserCheck
                    aria-hidden
                    size={18}
                    className={here.length ? 'text-status-ready' : 'text-text-tertiary'}
                  />
                  {t('presentNow', { n: here.length, total: s.shift_members.length })}
                </p>
                <ul className="flex flex-wrap gap-2">
                  {s.shift_members.map((m) => (
                    <li
                      key={m.user_id}
                      className="inline-flex items-center gap-2 rounded-full border border-border py-1 pe-3 ps-1 text-label"
                    >
                      <Avatar name={name(m.user_id)} size={28} />
                      {name(m.user_id)}
                      <span
                        className={
                          present.has(m.user_id)
                            ? 'text-caption font-semibold text-status-ready'
                            : 'text-caption text-text-tertiary'
                        }
                      >
                        {present.has(m.user_id) ? t('present') : t('absent')}
                      </span>
                    </li>
                  ))}
                  {s.shift_members.length === 0 && (
                    <li className="text-label text-text-secondary">{t('noMembers')}</li>
                  )}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
      {editing && (
        <ShiftDialog
          site={site}
          companyId={companyId}
          shift={editing === 'new' ? null : editing}
          members={members}
          onClose={() => setEditing(null)}
          onSaved={onChanged}
        />
      )}
    </div>
  );
}

function ShiftDialog({
  site,
  companyId,
  shift,
  members,
  onClose,
  onSaved,
}: {
  site: string;
  companyId: string;
  shift: Shift | null;
  members: MemberOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('console.shifts');
  const tc = useTranslations('console.common');
  const locale = useLocale() as Locale;
  const name0 = (shift?.name ?? { ar: '' }) as { ar: string; en?: string };
  const [name, setName] = useState({ ar: name0.ar, en: name0.en ?? '' });
  const [starts, setStarts] = useState(shift?.starts.slice(0, 5) ?? '06:00');
  const [ends, setEnds] = useState(shift?.ends.slice(0, 5) ?? '14:00');
  const [days, setDays] = useState<string[]>((shift?.days ?? DAYS).map(String));
  const [who, setWho] = useState<string[]>(shift?.shift_members.map((m) => m.user_id) ?? []);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const dayShort = (d: number) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 10, 15 + d)),
    );

  async function save() {
    setBusy(true);
    const db = supabaseBrowser();
    const row = {
      company_id: companyId,
      site_id: site,
      name: name.en ? name : { ar: name.ar },
      starts,
      ends,
      days: days.map(Number).sort(),
    };
    const res = shift
      ? await db.from('shifts').update(row).eq('id', shift.id).select('id').single()
      : await db.from('shifts').insert(row).select('id').single();
    let ok = !res.error;
    if (ok) {
      const id = (res.data as Pick<Tables<'shifts'>, 'id'>).id;
      const before = shift?.shift_members.map((m) => m.user_id) ?? [];
      const removed = before.filter((u) => !who.includes(u));
      const added = who.filter((u) => !before.includes(u));
      if (removed.length)
        ok = !(await db.from('shift_members').delete().eq('shift_id', id).in('user_id', removed))
          .error;
      if (ok && added.length)
        ok = !(
          await db
            .from('shift_members')
            .insert(added.map((u) => ({ company_id: companyId, shift_id: id, user_id: u })))
        ).error;
    }
    setBusy(false);
    if (!ok) setFailed(true);
    else {
      onSaved();
      onClose();
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      variant="sheet"
      title={shift ? t('edit') : t('new')}
      closeLabel={tc('cancel')}
      footer={
        <Button
          size="console"
          fullWidth
          disabled={!name.ar.trim() || starts === ends || days.length === 0 || busy}
          onClick={save}
        >
          {tc('save')}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field htmlFor="sh-ar" label={t('nameAr')}>
          <TextInput
            id="sh-ar"
            value={name.ar}
            placeholder={t('nameExample')}
            onChange={(e) => setName({ ...name, ar: e.target.value })}
          />
        </Field>
        <Field htmlFor="sh-en" label={t('nameEn')}>
          <TextInput
            id="sh-en"
            dir="ltr"
            value={name.en}
            onChange={(e) => setName({ ...name, en: e.target.value })}
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field htmlFor="sh-from" label={t('starts')}>
            <TextInput
              id="sh-from"
              type="time"
              lang="en"
              value={starts}
              onChange={(e) => setStarts(e.target.value)}
            />
          </Field>
          <Field
            htmlFor="sh-to"
            label={t('ends')}
            hint={ends < starts ? t('overnight') : undefined}
          >
            <TextInput
              id="sh-to"
              type="time"
              lang="en"
              value={ends}
              onChange={(e) => setEnds(e.target.value)}
            />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-label font-semibold">{t('days')}</legend>
          <ChipGroup<string>
            multiple
            label={t('days')}
            value={days}
            onChange={setDays}
            options={DAYS.map((d) => ({ value: String(d), label: dayShort(d) }))}
          />
        </fieldset>
        <fieldset className="flex flex-col gap-2">
          <legend className="flex items-center gap-2 pb-2 text-label font-semibold">
            <Users aria-hidden size={18} />
            {t('members')}
          </legend>
          {members.length === 0 ? (
            <p className="text-label text-text-secondary">{t('noSiteMembers')}</p>
          ) : (
            <ChipGroup<string>
              multiple
              label={t('members')}
              value={who}
              onChange={setWho}
              options={members.map((m) => ({ value: m.user_id, label: m.name }))}
            />
          )}
        </fieldset>
        {failed && <InlineAlert tone="danger" icon={TriangleAlert} title={t('saveFailed')} />}
      </div>
    </Dialog>
  );
}
