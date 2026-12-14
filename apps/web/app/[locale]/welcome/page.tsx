'use client';

import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Illustration, type IllustrationName } from '@/components/illustrations';
import { Button } from '@/components/ui/button';
import { useRouter } from '@/i18n/navigation';
import { recordConsent } from '@/lib/auth/actions';
import { cn } from '@/lib/cn';

type Perm = 'data_processing' | 'notifications' | 'camera' | 'location';
const ORDER: Perm[] = ['data_processing', 'notifications', 'camera', 'location'];
const ART: Record<Perm, IllustrationName> = {
  data_processing: 'team',
  notifications: 'notifications',
  camera: 'camera',
  location: 'location',
};

async function request(perm: Perm): Promise<'granted' | 'denied'> {
  try {
    if (perm === 'data_processing') return 'granted';
    if (perm === 'notifications') {
      if (!('Notification' in window)) return 'denied';
      return (await Notification.requestPermission()) === 'granted' ? 'granted' : 'denied';
    }
    if (perm === 'camera') {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      s.getTracks().forEach((tr) => tr.stop());
      return 'granted';
    }
    return await new Promise((resolve) =>
      navigator.geolocation.getCurrentPosition(
        () => resolve('granted'),
        () => resolve('denied'),
        { timeout: 8000 },
      ),
    );
  } catch {
    return 'denied';
  }
}

export default function WelcomePage() {
  return (
    <Suspense>
      <WelcomeScreen />
    </Suspense>
  );
}

/**
 * تمهيد الأذونات (البرومبت §10.7.2): شاشة ودّية لكل إذن برسمة وسبب بجملة واحدة قبل طلب النظام.
 * كل قرار يُسجّل في جدول الموافقات (PDPL)، ويمكن سحبه لاحقاً من "حسابي".
 */
function WelcomeScreen() {
  const t = useTranslations('permissions');
  const tc = useTranslations('common');
  const router = useRouter();
  const params = useSearchParams();
  // بعد أسئلة الملف تكون الخصوصية قد سُجّلت، فنبدأ من الإشعارات
  const [i, setI] = useState(params.get('skip') === 'data' ? 1 : 0);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);
  const perm = ORDER[i]!;

  const next = () => {
    setDenied(false);
    if (i < ORDER.length - 1) setI(i + 1);
    else router.replace(params.get('next') || '/m');
  };

  const decide = async (granted: boolean) => {
    setBusy(true);
    await recordConsent(perm, granted);
    setBusy(false);
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10">
      <p className="text-center text-label font-semibold text-text-secondary">
        {t('step', { current: i + 1, total: ORDER.length })}
      </p>
      <ol aria-hidden className="flex justify-center gap-2">
        {ORDER.map((p, n) => (
          <li
            key={p}
            className={cn(
              'h-2 rounded-full transition-all duration-base',
              n === i ? 'w-8 bg-primary' : 'w-2 bg-border-strong',
            )}
          />
        ))}
      </ol>
      <section className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
        <Illustration name={ART[perm]} />
        <h1 className="text-h1 font-bold">{denied ? t('deniedTitle') : t(`${perm}.title`)}</h1>
        <p className="max-w-sm text-body-lg text-text-secondary">
          {denied ? t('deniedBody', { name: t(`${perm}.name`) }) : t(`${perm}.body`)}
        </p>
      </section>
      <div className="flex flex-col gap-2">
        {denied ? (
          <Button size="primary" fullWidth onClick={next}>
            {tc('openSettings')}
          </Button>
        ) : (
          <Button
            size="primary"
            fullWidth
            loading={busy}
            onClick={async () => {
              const result = await request(perm);
              await decide(result === 'granted');
              if (result === 'denied') setDenied(true);
              else next();
            }}
          >
            {perm === 'data_processing' ? t('agree') : t('allow')}
          </Button>
        )}
        {perm !== 'data_processing' && (
          <Button
            size="field"
            variant="ghost"
            fullWidth
            disabled={busy}
            onClick={async () => {
              await decide(false);
              next();
            }}
          >
            {t('notNow')}
          </Button>
        )}
      </div>
    </main>
  );
}
