/**
 * شعار تك: مربع بزوايا 22.6%، نقطتا التاء فوق علامة صح.
 * الألوان من رموز brand-bg و brand-mark.
 */
export function LogoMark({ size = 40, title }: { size?: number; title?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className="shrink-0"
    >
      <rect width="512" height="512" rx="116" className="fill-brand-bg" />
      <circle cx="206" cy="158" r="30" className="fill-brand-mark" />
      <circle cx="290" cy="158" r="30" className="fill-brand-mark" />
      <path
        d="M138 286 L222 370 L378 214"
        fill="none"
        strokeWidth="56"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-brand-mark"
      />
    </svg>
  );
}

export function Logo({ name }: { name: string }) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoMark size={40} />
      <span className="font-brand text-h1 font-bold">{name}</span>
    </span>
  );
}
