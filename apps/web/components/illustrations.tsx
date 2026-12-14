/**
 * رسومات خطية أصلية بلونين (البرومبت §10.4): الأخضر المزرق للخط، والزعفراني للمسة واحدة.
 * خط 2، زوايا دائرية، محايدة للقطاع (DESIGN §8). الألوان من الرموز عبر الأصناف.
 */
export type IllustrationName =
  | 'empty-tasks'
  | 'empty-approvals'
  | 'empty-requests'
  | 'empty-chat'
  | 'offline'
  | 'error'
  | 'notifications'
  | 'camera'
  | 'location'
  | 'ready'
  | 'team';

const P = {
  fill: 'none',
  strokeWidth: 3,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function Frame({ children, label }: { children: React.ReactNode; label?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      width="160"
      height="120"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="h-auto w-40 max-w-full"
    >
      {/* أرضية خفيفة توحّد كل الرسومات */}
      <ellipse cx="80" cy="108" rx="56" ry="6" className="fill-primary-subtle" />
      {children}
    </svg>
  );
}

const line = 'stroke-primary';
const accent = 'stroke-accent';
const accentFill = 'fill-accent';

export function Illustration({ name, label }: { name: IllustrationName; label?: string }) {
  switch (name) {
    case 'empty-tasks':
      return (
        <Frame label={label}>
          <rect x="44" y="18" width="72" height="84" rx="10" {...P} className={line} />
          <rect x="62" y="12" width="36" height="14" rx="6" {...P} className={line} />
          <path d="M58 52l8 8 14-16" {...P} className={line} />
          <path d="M88 56h16M58 80h46" {...P} className={line} />
          <circle cx="124" cy="30" r="8" {...P} className={accent} />
          <path d="M124 14v4M124 42v4M108 30h4M136 30h4" {...P} className={accent} />
        </Frame>
      );
    case 'empty-approvals':
      return (
        <Frame label={label}>
          <rect x="34" y="28" width="92" height="66" rx="10" {...P} className={line} />
          <path d="M34 46h92" {...P} className={line} />
          <circle cx="80" cy="70" r="14" {...P} className={line} />
          <path d="M73 70l5 5 9-10" {...P} className={accent} />
        </Frame>
      );
    case 'empty-requests':
      return (
        <Frame label={label}>
          <path d="M40 46l40-20 40 20v44l-40 20-40-20z" {...P} className={line} />
          <path d="M40 46l40 20 40-20M80 66v44" {...P} className={line} />
          <path d="M60 36l40 20" {...P} className={accent} />
        </Frame>
      );
    case 'empty-chat':
      return (
        <Frame label={label}>
          <path
            d="M30 30h70a10 10 0 0110 10v30a10 10 0 01-10 10H56l-16 14V80H30a10 10 0 01-10-10V40a10 10 0 0110-10z"
            {...P}
            className={line}
          />
          <path d="M44 50h44M44 62h28" {...P} className={line} />
          <circle cx="128" cy="42" r="12" {...P} className={accent} />
        </Frame>
      );
    case 'offline':
      return (
        <Frame label={label}>
          <path
            d="M36 62a62 62 0 0188 0M50 76a42 42 0 0160 0M64 90a22 22 0 0132 0"
            {...P}
            className={line}
          />
          <circle cx="80" cy="100" r="3" className="fill-primary" />
          <path d="M40 26l80 80" {...P} className={accent} />
        </Frame>
      );
    case 'error':
      return (
        <Frame label={label}>
          <circle cx="80" cy="58" r="38" {...P} className={line} />
          <path d="M80 38v26" {...P} className={accent} />
          <circle cx="80" cy="78" r="3.5" className={accentFill} />
        </Frame>
      );
    case 'notifications':
      return (
        <Frame label={label}>
          <path d="M54 82V58a26 26 0 0152 0v24l8 10H46z" {...P} className={line} />
          <path d="M72 96a8 8 0 0016 0" {...P} className={line} />
          <path d="M118 36a30 30 0 0110 20M42 36a30 30 0 00-10 20" {...P} className={accent} />
        </Frame>
      );
    case 'camera':
      return (
        <Frame label={label}>
          <rect x="30" y="36" width="100" height="64" rx="12" {...P} className={line} />
          <path d="M60 36l8-12h24l8 12" {...P} className={line} />
          <circle cx="80" cy="68" r="18" {...P} className={line} />
          <circle cx="114" cy="50" r="4" className={accentFill} />
        </Frame>
      );
    case 'location':
      return (
        <Frame label={label}>
          <circle cx="80" cy="70" r="34" {...P} strokeDasharray="4 8" className={accent} />
          <path d="M80 92s-22-20-22-38a22 22 0 0144 0c0 18-22 38-22 38z" {...P} className={line} />
          <circle cx="80" cy="54" r="7" {...P} className={line} />
        </Frame>
      );
    case 'ready':
      return (
        <Frame label={label}>
          <circle cx="80" cy="58" r="40" {...P} strokeWidth={8} className="stroke-status-ready" />
          <path d="M62 60l12 12 26-28" {...P} strokeWidth={6} className="stroke-status-ready" />
          <path d="M128 22l4 8 8 4-8 4-4 8-4-8-8-4 8-4z" {...P} className={accent} />
        </Frame>
      );
    case 'team':
      return (
        <Frame label={label}>
          <circle cx="58" cy="46" r="14" {...P} className={line} />
          <circle cx="104" cy="46" r="14" {...P} className={line} />
          <path d="M32 96a26 26 0 0152 0M78 96a26 26 0 0152 0" {...P} className={line} />
          <path d="M74 70l6 6 10-12" {...P} className={accent} />
        </Frame>
      );
  }
}
