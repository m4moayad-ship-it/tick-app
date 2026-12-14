import type { ItemState, ReadinessOutcome } from '@tick/domain';
import { cn } from '@/lib/cn';

/**
 * حلقة الجاهزية: هوية المنتج (البرومبت §10.1).
 * قطاع لكل متطلب، تمتلئ من البداية، وتتحول لدائرة خضراء مغلقة بعلامة صح عند الجاهزية.
 * اتجاه الامتلاء يتبع اتجاه اللغة؛ النص في المنتصف لا ينعكس.
 */
export type RingSize = 'lg' | 'md' | 'sm';

const GEOMETRY: Record<RingSize, { px: number; stroke: number; gap: number }> = {
  lg: { px: 160, stroke: 14, gap: 5 },
  md: { px: 40, stroke: 5, gap: 10 },
  sm: { px: 24, stroke: 3.5, gap: 0 },
};

const STROKE: Record<ItemState | 'empty', string> = {
  met: 'stroke-status-ready',
  pending: 'stroke-status-checking',
  missing: 'stroke-status-blocked',
  empty: 'stroke-border',
};

/** ترتيب ثابت: المكتمل أولاً ثم بانتظار التأكيد ثم الناقص، فتبدو الحلقة كأنها تمتلئ. */
const ORDER: Record<ItemState, number> = { met: 0, pending: 1, missing: 2 };

function arc(cx: number, r: number, startDeg: number, endDeg: number): string {
  const toXY = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cx + r * Math.sin(rad)] as const;
  };
  const [x1, y1] = toXY(startDeg);
  const [x2, y2] = toXY(endDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(3)} ${y1.toFixed(3)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(3)} ${y2.toFixed(3)}`;
}

export interface ReadinessRingProps {
  states: readonly ItemState[];
  outcome: ReadinessOutcome;
  size?: RingSize;
  /** وصف كامل لقارئ الشاشة، مثل "الجاهزية: 5 من 7. ناقص: رز بسمتي". */
  label: string;
  /** محتوى المنتصف للحجم الكبير (الرقم والحالة). */
  children?: React.ReactNode;
  className?: string;
}

export function ReadinessRing({
  states,
  outcome,
  size = 'md',
  label,
  children,
  className,
}: ReadinessRingProps) {
  const { px, stroke, gap } = GEOMETRY[size];
  const r = (px - stroke) / 2;
  const c = px / 2;
  const ready = outcome === 'ready';
  const sorted = [...states].sort((a, b) => ORDER[a] - ORDER[b]);
  const n = Math.max(sorted.length, 1);
  const met = states.filter((s) => s === 'met').length;
  const segmented = size !== 'sm' && n > 1 && !ready;
  const span = 360 / n;

  return (
    <div
      role="img"
      aria-label={label}
      className={cn('relative inline-grid shrink-0 place-items-center', className)}
      style={{ width: px / 16 + 'rem', height: px / 16 + 'rem' }}
    >
      <svg
        viewBox={`0 0 ${px} ${px}`}
        className="absolute inset-0 size-full rtl:-scale-x-100"
        aria-hidden
      >
        {/* المسار الخلفي */}
        <circle cx={c} cy={c} r={r} fill="none" strokeWidth={stroke} className={STROKE.empty} />

        {ready ? (
          <circle
            cx={c}
            cy={c}
            r={r}
            fill="none"
            strokeWidth={stroke}
            className="tk-ring-close stroke-status-ready"
            pathLength={100}
          />
        ) : segmented ? (
          sorted.map((state, i) => (
            <path
              key={i}
              d={arc(c, r, i * span + gap / 2, (i + 1) * span - gap / 2)}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={
                state === 'pending' && size === 'lg' ? `${stroke * 0.2} ${stroke * 1.1}` : undefined
              }
              className={cn(STROKE[state], 'transition-[stroke] duration-ring ease-standard')}
            />
          ))
        ) : (
          met > 0 && (
            <circle
              cx={c}
              cy={c}
              r={r}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap="round"
              pathLength={100}
              strokeDasharray={`${(met / n) * 100} 100`}
              transform={`rotate(-90 ${c} ${c})`}
              className={cn(
                outcome === 'blocked' ? STROKE.missing : STROKE.met,
                'transition-[stroke-dasharray] duration-ring ease-standard',
              )}
            />
          )
        )}
      </svg>

      {ready ? (
        <svg
          viewBox="0 0 24 24"
          aria-hidden
          className="relative"
          style={{ width: (px * 0.42) / 16 + 'rem' }}
        >
          <path
            d="M5 12.5l4.5 4.5L19 7.5"
            fill="none"
            strokeWidth={size === 'sm' ? 3.5 : 3}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className="tk-check-draw stroke-status-ready"
          />
        </svg>
      ) : (
        size === 'lg' && (
          <div className="relative flex flex-col items-center text-center">{children}</div>
        )
      )}
      {size === 'md' && !ready && (
        <span className="relative text-caption font-bold tabular-nums text-text" aria-hidden>
          {met}/{states.length}
        </span>
      )}
    </div>
  );
}
