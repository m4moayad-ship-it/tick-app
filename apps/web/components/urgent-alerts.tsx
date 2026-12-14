'use client';

import { Siren, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { Link } from '@/i18n/navigation';
import { haptic } from '@/lib/haptics';
import { usePreferences } from '@/lib/preferences';
import { supabaseBrowser } from '@/lib/supabase/client';

type Alert = { id: string; kind: 'escalation' | 'nobody_on_shift' | 'message'; href: string };

let audio: AudioContext | null = null;

/** نغمة عاجلة بـ Web Audio (بلا ملف صوت): ثلاث نبضات صاعدة */
function playUrgent() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') void audio.resume();
    const t0 = audio.currentTime;
    for (let i = 0; i < 3; i++) {
      for (const [f, dt] of [
        [880, 0],
        [1175, 0.14],
      ] as const) {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = 'square';
        osc.frequency.value = f;
        const start = t0 + i * 0.45 + dt;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);
        osc.connect(gain).connect(audio.destination);
        osc.start(start);
        osc.stop(start + 0.14);
      }
    }
  } catch {
    // المتصفح منع الصوت قبل أي لمسة: يبقى الشريط المرئي والاهتزاز
  }
}

/**
 * التنبيه العاجل داخل التطبيق: تصعيد يخصني، أو غياب المناوبة، أو رسالة عاجلة في محادثاتي.
 * صوت (إن فعّله الشخص) + اهتزاز + شريط مرئي دائماً (الصوت والاهتزاز لهما مرادف بصري).
 */
export function UrgentAlerts() {
  const t = useTranslations('urgent');
  const { session } = useSession();
  const prefs = usePreferences();
  const me = session?.claims.sub ?? null;
  const co = session?.company?.id ?? null;
  const [alert, setAlert] = useState<Alert | null>(null);
  const soundRef = useRef(prefs.urgentSound);
  useEffect(() => {
    soundRef.current = prefs.urgentSound;
  });

  // يفتح الصوت بعد أول لمسة (سياسة المتصفحات)
  useEffect(() => {
    const unlock = () => {
      audio ??= new AudioContext();
      void audio.resume();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (!me || !co) return;
    const raise = (a: Alert) => {
      setAlert(a);
      haptic('error');
      if (soundRef.current) playUrgent();
    };
    const db = supabaseBrowser();
    const channel = db
      .channel(`urgent:${me}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` },
        (p) => {
          const n = p.new as { id: string; kind: string; task_id: string | null };
          if (n.kind === 'escalation' || n.kind === 'nobody_on_shift') {
            raise({ id: n.id, kind: n.kind, href: n.task_id ? `/m/tasks/${n.task_id}` : '/m' });
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `company_id=eq.${co}` },
        (p) => {
          const m = p.new as {
            id: number;
            urgent: boolean;
            author_id: string | null;
            conversation_id: string;
          };
          if (m.urgent && m.author_id !== me)
            raise({ id: String(m.id), kind: 'message', href: `/m/chat/${m.conversation_id}` });
        },
      )
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [me, co]);

  if (!alert) return null;
  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-[60] flex justify-center p-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      <div className="flex w-full max-w-lg items-center gap-3 rounded-xl bg-status-blocked p-3 text-on-primary shadow-lg">
        <Siren aria-hidden size={26} className="shrink-0 motion-safe:animate-pulse" />
        <Link
          href={alert.href}
          onClick={() => setAlert(null)}
          className="flex min-w-0 flex-1 flex-col"
        >
          <span className="text-body font-bold">{t(`title.${alert.kind}`)}</span>
          <span className="text-label underline-offset-4">{t('open')}</span>
        </Link>
        <button
          type="button"
          onClick={() => setAlert(null)}
          aria-label={t('dismiss')}
          className="inline-flex size-touch-min shrink-0 items-center justify-center rounded-full hover:bg-on-primary/15"
        >
          <X aria-hidden size={22} />
        </button>
      </div>
    </div>
  );
}
