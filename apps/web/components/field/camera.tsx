'use client';

import { Check, RotateCcw, X, Zap, ZapOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { IMAGE_RULES } from '@tick/domain';
import { scaledCanvas } from '@/lib/image';
import { haptic } from '@/lib/haptics';

/**
 * الكاميرا (البرومبت §10.6 و§8): شاشة كاملة، من الكاميرا فقط (لا استوديو)،
 * إطار توجيه مع تلميح الخطوة، زر تصوير 80، فلاش حيث يدعمه الجهاز،
 * ومعاينة بالعلامة المائية (الوقت، المكان، المهمة) قبل الاستخدام.
 * بدون كاميرا: في شركات العرض فقط صورة تجريبية مرسومة بنفس العلامة المائية (للعرض على كمبيوتر)؛
 * في الشركات الحقيقية لا تصوير بدون كاميرا (لا صور وهمية — قاعدة 2).
 */
export interface CameraResult {
  dataUrl: string;
  takenAt: string;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function stamp(canvas: HTMLCanvasElement, lines: string[]) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const pad = Math.round(canvas.width * 0.03);
  const size = Math.round(canvas.width * 0.032);
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const h = lines.length * size * 1.45 + pad;
  ctx.fillStyle = 'rgb(0 0 0 / 0.55)';
  ctx.fillRect(0, canvas.height - h - pad, canvas.width, h + pad);
  ctx.fillStyle = cssVar('--tk-on-primary') || 'white';
  ctx.textBaseline = 'top';
  // الختم يتبع اتجاه اللغة: يمين في العربية والأردو
  const rtl = document.documentElement.dir === 'rtl';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'start';
  const x = rtl ? canvas.width - pad : pad;
  lines.forEach((line, i) => ctx.fillText(line, x, canvas.height - h + i * size * 1.45 - pad / 2));
}

export function Camera({
  open,
  hint,
  watermark,
  onClose,
  onUse,
  demoFallback = false,
  facing = 'environment',
}: {
  open: boolean;
  hint?: string;
  watermark: string[];
  demoFallback?: boolean;
  /** الأمامية لسيلفي الحضور */
  facing?: 'environment' | 'user';
  onClose: () => void;
  onUse: (r: CameraResult) => void;
}) {
  const t = useTranslations('camera');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<'starting' | 'live' | 'unavailable' | 'preview'>('starting');
  const [photo, setPhoto] = useState<CameraResult | null>(null);
  const [torch, setTorch] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  /** يزيد عند "أعد التصوير" لتشغيل الكاميرا من جديد. */
  const [session, setSession] = useState(0);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported');
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: facing === 'user' ? 960 : 1600 } },
          audio: false,
        });
        if (cancelled) return s.getTracks().forEach((tr) => tr.stop());
        stream.current = s;
        const caps = s.getVideoTracks()[0]?.getCapabilities?.() as MediaTrackCapabilities & {
          torch?: boolean;
        };
        setTorchSupported(Boolean(caps?.torch));
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play();
        }
        setState('live');
      } catch {
        setState('unavailable');
      }
    })();
    return () => {
      cancelled = true;
      stop();
      setState('starting');
      setPhoto(null);
    };
  }, [open, session, stop, facing]);

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch((v) => !v);
    } catch {
      setTorchSupported(false);
    }
  };

  const capture = () => {
    const purpose = facing === 'user' ? 'selfie' : 'photo';
    let canvas = document.createElement('canvas');
    const takenAt = new Date().toISOString();
    if (state === 'live' && video.current) {
      // ضغط قبل الرفع: الضلع الأطول حسب IMAGE_RULES
      canvas = scaledCanvas(
        video.current,
        video.current.videoWidth,
        video.current.videoHeight,
        purpose,
      );
    } else {
      // صورة تجريبية للعرض فقط عند غياب الكاميرا
      canvas.width = 1200;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = cssVar('--tk-primary-subtle') || '#eee';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = cssVar('--tk-primary') || '#333';
        ctx.lineWidth = 18;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(600, 400, 200, 0, Math.PI * 2);
        ctx.moveTo(500, 410);
        ctx.lineTo(570, 480);
        ctx.lineTo(710, 330);
        ctx.stroke();
      }
    }
    stamp(canvas, watermark);
    haptic('tap');
    stop();
    setPhoto({ dataUrl: canvas.toDataURL('image/webp', IMAGE_RULES[purpose].quality), takenAt });
    setState('preview');
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal
      aria-label={t('title')}
      className="fixed inset-0 z-50 flex flex-col bg-text text-on-primary [color-scheme:dark]"
    >
      <div className="flex items-center justify-between px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('close')}
          className="inline-flex size-touch-min items-center justify-center rounded-full"
        >
          <X aria-hidden size={28} />
        </button>
        {torchSupported && state === 'live' && (
          <button
            type="button"
            onClick={toggleTorch}
            aria-pressed={torch}
            aria-label={t('flash')}
            className="inline-flex size-touch-min items-center justify-center rounded-full"
          >
            {torch ? <Zap aria-hidden size={26} /> : <ZapOff aria-hidden size={26} />}
          </button>
        )}
      </div>

      <div className="relative flex flex-1 items-center justify-center overflow-hidden">
        {state === 'preview' && photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- صورة محلية مولّدة (data URL)
          <img
            src={photo.dataUrl}
            alt={t('previewAlt')}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <>
            <video
              ref={video}
              playsInline
              muted
              className={state === 'live' ? 'size-full object-cover' : 'hidden'}
            />
            {state === 'unavailable' && (
              <p className="max-w-xs px-6 text-center text-body">{t('unavailable')}</p>
            )}
            {/* إطار التوجيه */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-dashed border-on-primary/70"
            />
            {hint && (
              <p className="absolute inset-x-12 top-12 rounded-lg bg-text/70 px-4 py-2 text-center text-label font-semibold">
                {hint}
              </p>
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-center gap-6 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4">
        {state === 'preview' && photo ? (
          <div className="flex w-full max-w-md flex-col gap-3">
            <p className="text-center text-caption opacity-80">{t('watermarkNote')}</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSession((n) => n + 1)}
                className="inline-flex min-h-touch-min items-center justify-center gap-2 rounded-xl border border-on-primary/50 px-4 text-label font-semibold text-on-primary hover:bg-on-primary/10"
              >
                <RotateCcw aria-hidden size={22} />
                {t('retake')}
              </button>
              <Button size="field" icon={Check} onClick={() => onUse(photo)}>
                {t('use')}
              </Button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={capture}
            disabled={state === 'starting' || (state === 'unavailable' && !demoFallback)}
            aria-label={t('capture')}
            className="inline-flex size-touch-capture items-center justify-center rounded-full border-4 border-on-primary disabled:opacity-40"
          >
            <span className="size-16 rounded-full bg-on-primary" />
          </button>
        )}
      </div>
    </div>
  );
}
