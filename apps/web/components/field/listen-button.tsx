'use client';

import { LOCALE_META, type Locale } from '@tick/i18n';
import { Square, Volume2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * زر "استمع" (البرومبت §3): يقرأ التعليمات بصوت الجهاز بلغة الموظف.
 * إذا لم يجد صوتاً للغة على الجهاز يقول ذلك بوضوح بدل أن يقرأ بلغة خاطئة (ARCHITECTURE §1).
 */
export function ListenButton({ text }: { text: string }) {
  const t = useTranslations('run');
  const locale = useLocale() as Locale;
  const lang = LOCALE_META[locale].speech;
  const [speaking, setSpeaking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      const id = requestAnimationFrame(() => setAvailable(false));
      return () => cancelAnimationFrame(id);
    }
    const check = () => {
      const prefix = lang.split('-')[0]!;
      setAvailable(
        speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(prefix)),
      );
    };
    check();
    speechSynthesis.addEventListener('voiceschanged', check);
    return () => {
      speechSynthesis.removeEventListener('voiceschanged', check);
      speechSynthesis.cancel();
    };
  }, [lang]);

  const toggle = () => {
    if (speaking) {
      speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 0.9;
    const voice = speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0]!));
    if (voice) u.voice = voice;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    setSpeaking(true);
  };

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={available === false}
        aria-pressed={speaking}
        className={cn(
          'inline-flex min-h-touch-min items-center gap-2 rounded-full px-5 text-label font-bold transition-colors duration-fast',
          speaking ? 'bg-primary text-on-primary' : 'bg-primary-subtle text-primary',
          'disabled:bg-bg disabled:text-text-tertiary',
        )}
      >
        {speaking ? <Square aria-hidden size={20} /> : <Volume2 aria-hidden size={22} />}
        {speaking ? t('stopListening') : t('listen')}
      </button>
      {available === false && (
        <span className="text-caption text-text-secondary">{t('noVoice')}</span>
      )}
    </div>
  );
}
