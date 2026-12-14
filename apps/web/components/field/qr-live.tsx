'use client';

import { parseQrPayload, qrPayload, QR_REFRESH_S, type QrKind } from '@tick/domain';
import { Camera, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { InlineAlert } from '@/components/ui/primitives';
import { rpc } from '@/lib/tasks';
import { useQrScanner } from '@/lib/use-qr-scanner';

/**
 * باركود يتجدد كل 30 ثانية: يطلب رمزاً جديداً من القاعدة ويرسمه SVG بمكتبة qrcode المجانية.
 * الرمز صالح 45 ثانية فقط، فصورة قديمة له لا تنفع.
 */
export function RotatingQr({
  kind,
  fetchToken,
  alt,
  refreshLabel,
}: {
  kind: QrKind;
  fetchToken: () => Promise<string | null>;
  alt: string;
  /** نص العد التنازلي، يُعطى الثواني الباقية */
  refreshLabel: (s: number) => string;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [left, setLeft] = useState(QR_REFRESH_S);
  const fetchRef = useRef(fetchToken);
  useEffect(() => {
    fetchRef.current = fetchToken;
  });

  useEffect(() => {
    let alive = true;
    let next = 0;
    const load = async () => {
      const token = await fetchRef.current();
      if (!alive) return;
      if (!token) {
        setFailed(true);
        return;
      }
      const QRCode = (await import('qrcode')).default;
      const out = await QRCode.toString(qrPayload(kind, token), {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
      });
      if (!alive) return;
      setFailed(false);
      setSvg(out);
      next = Date.now() + QR_REFRESH_S * 1000;
      setLeft(QR_REFRESH_S);
    };
    void load();
    const tick = setInterval(() => {
      const s = Math.max(0, Math.ceil((next - Date.now()) / 1000));
      setLeft(s);
      if (next && s === 0) {
        next = 0;
        void load();
      }
    }, 1000);
    return () => {
      alive = false;
      clearInterval(tick);
    };
  }, [kind]);

  return (
    <div className="flex flex-col items-center gap-2">
      {svg ? (
        <div
          role="img"
          aria-label={alt}
          className="aspect-square w-full max-w-72 rounded-xl bg-surface p-2 [&>svg]:size-full"
          // SVG من مكتبة qrcode لنص نولّده نحن (بادئة + رمز سداسي)، لا مدخلات من المستخدم
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="aspect-square w-full max-w-72 animate-pulse rounded-xl bg-bg" />
      )}
      {failed ? (
        <InlineAlert tone="danger" icon={TriangleAlert} title={alt} />
      ) : (
        <p
          className="flex items-center gap-1 text-caption font-semibold text-text-secondary"
          aria-live="off"
        >
          <RefreshCw aria-hidden size={14} /> {refreshLabel(left)}
        </p>
      )}
    </div>
  );
}

/**
 * مسح باركود من تك بالكاميرا مباشرة فقط: لا خيار رفع صورة من الاستوديو.
 * يعيد الرمز إن كان من النوع المطلوب.
 */
export function QrScanDialog({
  kind,
  title,
  hint,
  onClose,
  onToken,
}: {
  kind: QrKind;
  title: string;
  hint: string;
  onClose: () => void;
  onToken: (token: string) => Promise<void> | void;
}) {
  const t = useTranslations('field.scan');
  const [paused, setPaused] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [busy, setBusy] = useState(false);
  const { video, failed } = useQrScanner(!busy && !paused, (value) => {
    const parsed = parseQrPayload(value);
    if (!parsed || parsed.kind !== kind) {
      setWrong(true);
      // يتوقف المسح عند أول رمز، فنعيد تشغيله بعد لحظة للمحاولة التالية
      setPaused(true);
      setTimeout(() => setPaused(false), 1200);
      return;
    }
    setWrong(false);
    setBusy(true);
    void Promise.resolve(onToken(parsed.token)).finally(() => setBusy(false));
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={hint}
      closeLabel={t('cancel')}
      footer={
        <Button variant="secondary" fullWidth icon={X} onClick={onClose}>
          {t('cancel')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 p-4">
        {!failed && (
          <video
            ref={video}
            playsInline
            muted
            aria-label={title}
            className="aspect-square w-full rounded-xl bg-text object-cover"
          />
        )}
        <p className="flex items-center gap-2 text-caption font-semibold text-text-secondary">
          <Camera aria-hidden size={16} /> {t('liveOnly')}
        </p>
        {failed && <InlineAlert tone="danger" icon={TriangleAlert} title={t('cameraFailed')} />}
        {wrong && <InlineAlert tone="warning" icon={TriangleAlert} title={t('notTick')} />}
      </div>
    </Dialog>
  );
}

/**
 * نافذة باركود الحضور للمشرف: تعمل والدوامات مطفأة، وتذكر إن كان الموقع مطلوباً معه.
 * تُستخدم في لوحة الميدان وصفحة الفريق وصفحة الحضور في اللوحة.
 */
export function AttendanceQrDialog({ site, onClose }: { site: string; onClose: () => void }) {
  const t = useTranslations('fieldOps.qr');
  const [withLocation, setWithLocation] = useState(false);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('title')}
      description={withLocation ? `${t('hint')} ${t('withLocation')}` : t('hint')}
      closeLabel={t('close')}
    >
      <div className="flex flex-col items-center gap-3 p-4">
        <RotatingQr
          kind="attendance"
          alt={t('alt')}
          refreshLabel={(s) => t('refreshIn', { s })}
          fetchToken={async () => {
            const res = await rpc<{ token: string; with_location: boolean }>(
              'attendance_qr_issue',
              { p_site: site },
            );
            setWithLocation(Boolean(res.data?.with_location));
            return res.data?.token ?? null;
          }}
        />
      </div>
    </Dialog>
  );
}
