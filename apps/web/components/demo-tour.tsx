'use client';

import { ChevronLeft, ChevronRight, Compass, Minimize2, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useSession } from '@/components/session-provider';
import { Button } from '@/components/ui/button';
import { demoSignIn } from '@/lib/auth/actions';
import { readTour, TOURS, writeTour, type TourStep } from '@/lib/demo-tour';
import { supabaseBrowser } from '@/lib/supabase/client';

function subscribe(cb: () => void) {
  window.addEventListener('tick:tour', cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener('tick:tour', cb);
    window.removeEventListener('storage', cb);
  };
}
const snapshot = () => localStorage.getItem('tick-tour') ?? '';

/** يذهب لخطوة: يبدّل حساب العرض إن لزم، ويجد المهمة بعنوانها، ثم يفتح الشاشة */
export async function goToStep(step: TourStep, locale: string, currentPerson: string | null) {
  if (step.as !== currentPerson) {
    const res = await demoSignIn(step.as);
    if (!res.ok) return false;
  }
  let path = step.target.kind === 'path' ? step.target.path : '';
  if (step.target.kind === 'task') {
    const { data } = await supabaseBrowser()
      .from('tasks')
      .select('id')
      .ilike('title->>ar', `%${step.target.match}%`)
      .neq('status', 'cancelled')
      .order('due_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!data) path = step.target.console ? '/console/tasks' : '/m/tasks';
    else
      path = step.target.console
        ? `/console/tasks?task=${data.id}`
        : `/m/tasks/${data.id}${step.target.suffix ?? ''}`;
  }
  // تحميل كامل عن قصد: الجلسة الجديدة (حساب عرض آخر) تصل لكل الشاشة ومزوّد الجلسة
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/${locale}${path}`);
  return true;
}

/**
 * الجولة الموجّهة: بطاقة صغيرة فوق شاشات العرض تشرح الخطوة وتنقل للتالية بالدور المناسب.
 * تظهر لشركات العرض فقط، ويمكن تصغيرها أو إنهاؤها.
 */
export function DemoTour() {
  const t = useTranslations('demo.tour');
  const locale = useLocale();
  const { session } = useSession();
  const raw = useSyncExternalStore(subscribe, snapshot, () => '');
  const tour = raw ? readTour() : null;
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setMounted(true), 0);
    return () => clearTimeout(id);
  }, []);
  if (!mounted || !tour || !session?.isDemo) return null;

  const steps = TOURS[tour.pack];
  const i = Math.min(tour.step, steps.length - 1);
  const person =
    (session.claims.app_metadata as { demo_person?: string } | undefined)?.demo_person ?? null;
  const go = async (n: number) => {
    setBusy(true);
    writeTour({ pack: tour.pack, step: n });
    const ok = await goToStep(steps[n]!, locale, person);
    if (!ok) setBusy(false);
  };

  if (tour.hidden) {
    return (
      <button
        type="button"
        onClick={() => writeTour({ ...tour, hidden: false })}
        className="fixed bottom-24 end-4 z-50 inline-flex min-h-touch-min items-center gap-2 rounded-full bg-primary px-4 text-label font-bold text-on-primary shadow-lg lg:bottom-6"
      >
        <Compass aria-hidden size={20} />
        {t('resume', { step: i + 1, total: steps.length })}
      </button>
    );
  }

  return (
    <aside
      aria-labelledby="tour-title"
      aria-live="polite"
      className="fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md flex-col gap-3 rounded-2xl border border-primary bg-surface-raised p-4 shadow-lg lg:bottom-6 lg:end-6 lg:mx-0 lg:ms-auto"
    >
      <div className="flex items-center gap-2">
        <Compass aria-hidden size={20} className="text-primary" />
        <span className="text-caption font-bold text-primary">
          {t('stepOf', { step: i + 1, total: steps.length })}
        </span>
        <span className="ms-auto flex gap-1">
          <button
            type="button"
            aria-label={t('minimize')}
            onClick={() => writeTour({ ...tour, hidden: true })}
            className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-bg"
          >
            <Minimize2 aria-hidden size={18} />
          </button>
          <button
            type="button"
            aria-label={t('end')}
            onClick={() => writeTour(null)}
            className="inline-flex size-9 items-center justify-center rounded-lg hover:bg-bg"
          >
            <X aria-hidden size={18} />
          </button>
        </span>
      </div>
      <h2 id="tour-title" className="text-card-title font-bold">
        {t(`${tour.pack}.${i}.title` as 'catering.0.title')}
      </h2>
      <p className="text-label leading-relaxed text-text-secondary">
        {t(`${tour.pack}.${i}.body` as 'catering.0.body')}
      </p>
      <div className="flex gap-2">
        {i > 0 && (
          <Button
            size="compact"
            variant="ghost"
            icon={ChevronRight}
            className="[&_svg]:ltr:rotate-180"
            disabled={busy}
            onClick={() => go(i - 1)}
          >
            {t('prev')}
          </Button>
        )}
        {i < steps.length - 1 ? (
          <Button
            size="compact"
            icon={ChevronLeft}
            className="ms-auto [&_svg]:ltr:rotate-180"
            loading={busy}
            onClick={() => go(i + 1)}
          >
            {t('next', { as: t(`people.${steps[i + 1]!.as}` as 'people.p-rafiq') })}
          </Button>
        ) : (
          <Button size="compact" className="ms-auto" onClick={() => writeTour(null)}>
            {t('finish')}
          </Button>
        )}
      </div>
    </aside>
  );
}
