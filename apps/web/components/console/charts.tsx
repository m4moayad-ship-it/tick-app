'use client';

import { useLocale } from 'next-intl';
import { LOCALE_META, type Locale } from '@tick/i18n';
import { cn } from '@/lib/cn';

/**
 * رسوم بيانية خفيفة بلا مكتبة ( معدّل): ألوان من الرموز، المحاور تتبع الاتجاه،
 * أرقام بعرض ثابت، وجدول بديل مخفي لقارئ الشاشة.
 */
export interface Series {
  key: string;
  label: string;
  /** صنف لون الخلفية من الرموز، مثل bg-status-ready. */
  color: string;
}

export function BarChart({
  data,
  series,
  caption,
  unit = '',
}: {
  data: Array<{ label: string; values: Record<string, number> }>;
  series: Series[];
  caption: string;
  unit?: string;
}) {
  const locale = useLocale() as Locale;
  const num = new Intl.NumberFormat(LOCALE_META[locale].intl);
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => d.values[s.key] ?? 0)));
  const stacked = series.length > 1;

  return (
    <figure className="flex flex-col gap-4">
      <figcaption className="sr-only">{caption}</figcaption>
      <div className="flex flex-wrap gap-4" aria-hidden>
        {series.map((s) => (
          <span
            key={s.key}
            className="inline-flex items-center gap-2 text-caption text-text-secondary"
          >
            <span className={cn('size-3 rounded-sm', s.color)} />
            {s.label}
          </span>
        ))}
      </div>
      <ul className="flex flex-col gap-3" aria-hidden>
        {data.map((d) => {
          const total = series.reduce((n, s) => n + (d.values[s.key] ?? 0), 0);
          return (
            <li
              key={d.label}
              className="grid grid-cols-[minmax(6rem,10rem)_1fr_3.5rem] items-center gap-3"
            >
              <span className="truncate text-label">{d.label}</span>
              <span className="flex h-6 overflow-hidden rounded-md bg-bg">
                {series.map((s) => {
                  const v = d.values[s.key] ?? 0;
                  return (
                    <span
                      key={s.key}
                      className={cn('h-full transition-[width] duration-slow', s.color)}
                      style={{
                        width: `${(v / (stacked ? Math.max(1, ...data.map((x) => series.reduce((n, ss) => n + (x.values[ss.key] ?? 0), 0))) : max)) * 100}%`,
                      }}
                    />
                  );
                })}
              </span>
              <span className="text-end text-label font-semibold tabular-nums">
                {num.format(total)}
                {unit}
              </span>
            </li>
          );
        })}
      </ul>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th />
            {series.map((s) => (
              <th key={s.key}>{s.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.label}>
              <th>{d.label}</th>
              {series.map((s) => (
                <td key={s.key}>{d.values[s.key] ?? 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** خط اتجاه بسيط؛ يرسم من جهة البداية (ينعكس في RTL). */
export function TrendLine({
  points,
  label,
  className = 'stroke-primary',
}: {
  points: number[];
  label: string;
  className?: string;
}) {
  const w = 300;
  const h = 80;
  const max = Math.max(...points, 1);
  const min = Math.min(...points, 0);
  const step = w / Math.max(points.length - 1, 1);
  const d = points
    .map(
      (p, i) =>
        `${i === 0 ? 'M' : 'L'} ${i * step} ${h - ((p - min) / (max - min || 1)) * (h - 8) - 4}`,
    )
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={label}
      className="h-20 w-full rtl:-scale-x-100"
      preserveAspectRatio="none"
    >
      <path
        d={d}
        fill="none"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        className={className}
      />
    </svg>
  );
}
