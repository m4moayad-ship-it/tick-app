/** حرف G بلون النص (ألوان التطبيق من رموز التصميم فقط). يمرّ لـ Button كأيقونة ليصطف مع النص. */
export function GoogleMark({
  size = 20,
}: {
  size?: number;
  strokeWidth?: number;
  'aria-hidden'?: boolean;
}) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M21.35 11.1H12v2.98h5.35c-.23 1.5-1.68 4.4-5.35 4.4-3.22 0-5.85-2.67-5.85-5.96S8.78 6.56 12 6.56c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 4.01 14.55 3 12 3 6.98 3 2.9 7.03 2.9 12s4.08 9 9.1 9c5.25 0 8.73-3.69 8.73-8.89 0-.6-.07-1.05-.15-1.51z" />
    </svg>
  );
}
