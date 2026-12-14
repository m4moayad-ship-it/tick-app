'use client';

import { Eraser } from 'lucide-react';
import { useEffect, useRef } from 'react';

/** لوح توقيع بالإصبع. اللون من الرموز. */
export function SignaturePad({
  label,
  clearLabel,
  onChange,
}: {
  label: string;
  clearLabel: string;
  /** dataUrl: صورة التوقيع (PNG) لحفظها مع الخطوة */
  onChange: (signed: boolean, dataUrl?: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.clientWidth * ratio;
    c.height = c.clientHeight * ratio;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = getComputedStyle(document.documentElement)
      .getPropertyValue('--tk-text')
      .trim();
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return [e.clientX - rect.left, e.clientY - rect.top] as const;
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-label font-semibold">{label}</span>
        <button
          type="button"
          onClick={() => {
            const c = canvas.current;
            c?.getContext('2d')?.clearRect(0, 0, c.width, c.height);
            onChange(false);
          }}
          className="inline-flex min-h-touch-console items-center gap-1.5 rounded-lg px-3 text-label font-semibold text-text-secondary hover:bg-bg"
        >
          <Eraser aria-hidden size={18} />
          {clearLabel}
        </button>
      </div>
      <canvas
        ref={canvas}
        aria-label={label}
        role="img"
        className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-border-input bg-surface"
        onPointerDown={(e) => {
          drawing.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = e.currentTarget.getContext('2d');
          const [x, y] = point(e);
          ctx?.beginPath();
          ctx?.moveTo(x, y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const ctx = e.currentTarget.getContext('2d');
          const [x, y] = point(e);
          ctx?.lineTo(x, y);
          ctx?.stroke();
        }}
        onPointerUp={() => {
          if (drawing.current) onChange(true, canvas.current?.toDataURL('image/png'));
          drawing.current = false;
        }}
      />
    </div>
  );
}
