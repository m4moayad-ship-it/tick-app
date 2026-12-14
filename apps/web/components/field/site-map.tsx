'use client';

import { MAP_STYLE_URL } from '@tick/domain';
import { LogIn, LogOut, MapPin, Minus, Plus, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { Map as MlMap, Marker as MlMarker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

export type LatLng = { lat: number; lng: number };
export type MapTone = 'ready' | 'checking' | 'blocked' | 'neutral' | 'primary';

export interface MapMarker {
  id: string;
  at: LatLng;
  /** النص الظاهر بجانب الأيقونة (الحالة لون + أيقونة + نص) */
  label: string;
  icon: 'point' | 'in' | 'out' | 'outside';
  tone: MapTone;
}

const ICONS: Record<MapMarker['icon'], LucideIcon> = {
  point: MapPin,
  in: LogIn,
  out: LogOut,
  outside: TriangleAlert,
};

const TONES: Record<MapTone, string> = {
  ready: 'bg-status-ready text-on-primary',
  checking: 'bg-status-checking text-on-primary',
  blocked: 'bg-status-blocked text-on-primary',
  neutral: 'bg-surface text-text ring-1 ring-border-strong',
  primary: 'bg-primary text-on-primary',
};

/** دائرة السياج كمضلع (64 ضلعاً) بالأمتار حول المركز. */
function circlePolygon(c: LatLng, radiusM: number): number[][] {
  const out: number[][] = [];
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((c.lat * Math.PI) / 180));
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * 2 * Math.PI;
    out.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)]);
  }
  return out;
}

/** ألوان طبقات الخريطة من رموز التصميم نفسها (حسب الوضع الفاتح/الداكن/التباين) */
function cssColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * خريطة حقيقية: MapLibre ببلاطات OpenFreeMap المجانية بلا مفتاح.
 * تُحمَّل المكتبة عند الحاجة فقط. الحدود (مضلع أو دائرة) ونقاط وعلامات بلون + أيقونة + نص.
 * لكل خريطة بديل نصي يمرّره المستدعي (children) ويبقى ظاهراً — وإن تعذّرت البلاطات تبقى القائمة.
 */
export function SiteMap({
  center,
  radiusM,
  boundary,
  markers = [],
  draft,
  onPick,
  label,
  className,
  children,
}: {
  center: LatLng | null;
  radiusM?: number | null;
  boundary?: LatLng[];
  markers?: MapMarker[];
  /** أركان أو نقطة قيد الرسم (وضع التعديل) */
  draft?: { corners?: LatLng[]; point?: LatLng | null };
  /** وضع التعديل: الضغط على الخريطة يعيد المكان */
  onPick?: (p: LatLng) => void;
  label: string;
  className?: string;
  children?: ReactNode;
}) {
  const t = useTranslations('fieldOps.map');
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const pickRef = useRef(onPick);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [els, setEls] = useState<Array<{ m: MapMarker; el: HTMLElement }>>([]);
  const live = useRef<MlMarker[]>([]);

  useEffect(() => {
    pickRef.current = onPick;
  });

  // إنشاء الخريطة مرة واحدة
  const hasCenter = center !== null;
  useEffect(() => {
    if (!hasCenter || !box.current) return;
    let cancelled = false;
    let instance: MlMap | null = null;
    // بلا اتصال أو بلاطات بطيئة: تبقى القائمة النصية
    const slow = setTimeout(() => {
      if (!cancelled && !map.current?.isStyleLoaded()) setFailed(true);
    }, 12_000);
    (async () => {
      try {
        const ml = await import('maplibre-gl');
        await import('maplibre-gl/dist/maplibre-gl.css');
        if (cancelled || !box.current) return;
        instance = new ml.Map({
          container: box.current,
          style: MAP_STYLE_URL,
          center: [center!.lng, center!.lat],
          zoom: 16,
          attributionControl: { compact: true },
          cooperativeGestures: false,
        });
        map.current = instance;
        instance.on('error', () => {
          if (!instance?.isStyleLoaded()) setFailed(true);
        });
        instance.on('click', (e) => pickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
        instance.on('load', () => {
          if (cancelled) return;
          setFailed(false);
          setReady(true);
        });
      } catch {
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(slow);
      live.current.forEach((m) => m.remove());
      live.current = [];
      instance?.remove();
      map.current = null;
      setReady(false);
    };
    // الخريطة تُبنى مرة (والمستدعي يعيد بناءها بمفتاح عند تغيير الموقع)؛ التحديثات أدناه
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasCenter]);

  // الحدود والرسم
  const boundaryKey = JSON.stringify(boundary);
  const cornersKey = JSON.stringify(draft?.corners);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !center) return;
    const primary = cssColor('--tk-primary');
    const draftColor = cssColor('--tk-status-checking');
    const ring =
      boundary && boundary.length >= 3
        ? [...boundary, boundary[0]!].map((p) => [p.lng, p.lat])
        : null;
    const poly = ring ?? (radiusM ? circlePolygon(center, radiusM) : null);
    const corners = draft?.corners ?? [];
    const data = {
      type: 'FeatureCollection' as const,
      features: [
        ...(poly
          ? [
              {
                type: 'Feature' as const,
                properties: { kind: 'fence' },
                geometry: { type: 'Polygon' as const, coordinates: [poly] },
              },
            ]
          : []),
        ...(corners.length >= 2
          ? [
              {
                type: 'Feature' as const,
                properties: { kind: 'draft' },
                geometry: {
                  type: 'LineString' as const,
                  coordinates: [...corners, ...(corners.length >= 3 ? [corners[0]!] : [])].map(
                    (p) => [p.lng, p.lat],
                  ),
                },
              },
            ]
          : []),
      ],
    };
    const src = m.getSource('tick-fence') as { setData?: (d: unknown) => void } | undefined;
    if (src?.setData) {
      src.setData(data);
    } else {
      m.addSource('tick-fence', { type: 'geojson', data });
      m.addLayer({
        id: 'tick-fence-fill',
        type: 'fill',
        source: 'tick-fence',
        filter: ['==', ['get', 'kind'], 'fence'],
        paint: { 'fill-color': primary, 'fill-opacity': 0.12 },
      });
      m.addLayer({
        id: 'tick-fence-line',
        type: 'line',
        source: 'tick-fence',
        filter: ['==', ['get', 'kind'], 'fence'],
        paint: { 'line-color': primary, 'line-width': 3 },
      });
      m.addLayer({
        id: 'tick-draft-line',
        type: 'line',
        source: 'tick-fence',
        filter: ['==', ['get', 'kind'], 'draft'],
        paint: { 'line-color': draftColor, 'line-width': 3, 'line-dasharray': [2, 1] },
      });
    }
    // تكبير يضم الحدود والعلامات
    const all = [
      ...(poly ?? []).map(([lng, lat]) => ({ lat: lat!, lng: lng! })),
      ...markers.map((x) => x.at),
      ...corners,
    ];
    if (all.length > 1) {
      const lats = all.map((p) => p.lat);
      const lngs = all.map((p) => p.lng);
      m.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: 48, maxZoom: 18, duration: 0 },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, boundaryKey, radiusM, center?.lat, center?.lng, cornersKey, markers.length]);

  // العلامات: عناصر DOM يرسم React محتواها (لون + أيقونة + نص)
  const markersKey = JSON.stringify(markers);
  const draftKey = JSON.stringify(draft);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    let cancelled = false;
    (async () => {
      const ml = await import('maplibre-gl');
      if (cancelled) return;
      live.current.forEach((x) => x.remove());
      const list = [
        ...markers,
        ...(draft?.corners ?? []).map((c, i) => ({
          id: `corner-${i}`,
          at: c,
          label: String(i + 1),
          icon: 'point' as const,
          tone: 'checking' as const,
        })),
        ...(draft?.point
          ? [
              {
                id: 'draft-point',
                at: draft.point,
                label: '',
                icon: 'point' as const,
                tone: 'checking' as const,
              },
            ]
          : []),
      ];
      const next = list.map((mk) => ({ m: mk, el: document.createElement('div') }));
      live.current = next.map(({ m: mk, el }) =>
        new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([mk.at.lng, mk.at.lat]).addTo(m),
      );
      setEls(next);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, markersKey, draftKey]);

  return (
    <figure className={cn('flex flex-col gap-3', className)}>
      {center ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-surface-raised">
          <div
            ref={box}
            role="region"
            aria-label={label}
            className={cn('h-80 w-full md:h-96', onPick && 'cursor-crosshair')}
          />
          {!ready && !failed && (
            <p className="absolute inset-0 grid place-items-center text-label text-text-secondary">
              {t('loading')}
            </p>
          )}
          {failed && (
            <p
              role="status"
              className="absolute inset-0 grid place-items-center bg-surface-raised p-4 text-center text-label font-semibold text-text-secondary"
            >
              {t('tilesFailed')}
            </p>
          )}
          {ready && (
            <div className="absolute end-2 top-2 flex flex-col gap-1">
              <button
                type="button"
                aria-label={t('zoomIn')}
                onClick={() => map.current?.zoomIn()}
                className="grid size-11 place-items-center rounded-lg bg-surface text-text shadow-sm ring-1 ring-border"
              >
                <Plus aria-hidden size={20} />
              </button>
              <button
                type="button"
                aria-label={t('zoomOut')}
                onClick={() => map.current?.zoomOut()}
                className="grid size-11 place-items-center rounded-lg bg-surface text-text shadow-sm ring-1 ring-border"
              >
                <Minus aria-hidden size={20} />
              </button>
            </div>
          )}
        </div>
      ) : (
        <p className="rounded-lg bg-surface-raised p-4 text-label text-text-secondary">
          {t('noLocation')}
        </p>
      )}
      {els.map(({ m: mk, el }) => createPortal(<MarkerChip marker={mk} />, el, mk.id))}
      {/* البديل النصي: نفس المعلومات كقائمة، ظاهر دائماً */}
      {children && <figcaption>{children}</figcaption>}
    </figure>
  );
}

function MarkerChip({ marker }: { marker: MapMarker }) {
  const Icon = ICONS[marker.icon];
  return (
    <span
      aria-hidden
      className={cn(
        'flex max-w-48 items-center gap-1 rounded-full px-2 py-1 text-caption font-bold shadow-sm',
        TONES[marker.tone],
      )}
    >
      <Icon size={14} strokeWidth={2.5} className="shrink-0" />
      {marker.label && <span className="truncate">{marker.label}</span>}
    </span>
  );
}
