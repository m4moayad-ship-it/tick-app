'use client';

import { useEffect, useRef, useState } from 'react';

type Detector = new (o: { formats: string[] }) => {
  detect: (v: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
};

/**
 * مسح QR بالكاميرا الخلفية: BarcodeDetector حيث يتوفر، وإلا jsQR (مجاني) على الإطارات.
 * يعمل ما دام active، ويستدعي onResult مرة عند أول رمز. failed = لا كاميرا أو رُفض الإذن (فيظهر الإدخال اليدوي).
 */
export function useQrScanner(active: boolean, onResult: (value: string) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef(onResult);
  useEffect(() => {
    cb.current = onResult;
  });

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let frame = 0;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (stopped || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const D = (window as unknown as { BarcodeDetector?: Detector }).BarcodeDetector;
        const detector = D ? new D({ formats: ['qr_code'] }) : null;
        const jsQR = detector ? null : (await import('jsqr')).default;
        const canvas = document.createElement('canvas');
        const tick = async () => {
          if (stopped || !video.current) return;
          let found: string | null = null;
          if (detector) {
            found = (await detector.detect(video.current))[0]?.rawValue ?? null;
          } else if (jsQR && video.current.videoWidth) {
            canvas.width = video.current.videoWidth;
            canvas.height = video.current.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
            ctx.drawImage(video.current, 0, 0);
            found =
              jsQR(
                ctx.getImageData(0, 0, canvas.width, canvas.height).data,
                canvas.width,
                canvas.height,
              )?.data ?? null;
          }
          if (found) {
            stopped = true;
            cb.current(found);
            return;
          }
          frame = requestAnimationFrame(() => void tick());
        };
        void tick();
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [active]);

  return { video, failed };
}
