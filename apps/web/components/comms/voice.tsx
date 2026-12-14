'use client';

import { pickVoiceMime, VOICE_BITRATE, VOICE_MAX_SECONDS, voiceSeconds } from '@tick/domain';
import { Mic, MicOff, SendHorizontal, Trash2, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { cn } from '@/lib/cn';
import { commsRpc, uploadPrivate, useSignedUrl } from '@/lib/comms';
import { haptic } from '@/lib/haptics';

const EXT: Record<string, string> = { webm: 'webm', ogg: 'ogg', mp4: 'm4a' };

type State =
  | { kind: 'idle' }
  | { kind: 'recording'; startedAt: number }
  | { kind: 'sending' }
  | { kind: 'error'; message: 'denied' | 'unsupported' | 'offline' | 'failed' | 'module_disabled' };

/**
 * رسالة صوتية: تسجيل أحادي مضغوط (Opus ≈ 24kbps، وmp4 في سفاري) يتوقف تلقائياً عند 60 ثانية،
 * يُرفع لمخزن الصوت الخاص ثم يُرسل. العدّاد والنقطة الحمراء والنص مرادف بصري للاهتزاز.
 */
export function VoiceRecorder({
  conversationId,
  disabled,
  onSent,
  onRecordingChange,
}: {
  conversationId: string;
  disabled?: boolean;
  onSent: () => void;
  onRecordingChange?: (recording: boolean) => void;
}) {
  const t = useTranslations('comms.voice');
  const { session } = useSession();
  const co = session?.company?.id ?? null;
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [now, setNow] = useState(Date.now());
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const discard = useRef(false);
  const stream = useRef<MediaStream | null>(null);

  const recording = state.kind === 'recording';
  const elapsed = recording ? Math.min(VOICE_MAX_SECONDS, (now - state.startedAt) / 1000) : 0;

  useEffect(() => {
    onRecordingChange?.(recording);
  }, [recording, onRecordingChange]);

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [recording]);

  // الحد 60 ثانية: يتوقف ويُرسل تلقائياً
  useEffect(() => {
    if (recording && elapsed >= VOICE_MAX_SECONDS) stop(false);
  });

  useEffect(
    () => () => {
      discard.current = true;
      if (rec.current?.state === 'recording') rec.current.stop();
      stream.current?.getTracks().forEach((tr) => tr.stop());
    },
    [],
  );

  async function start() {
    if (!navigator.onLine) return setState({ kind: 'error', message: 'offline' });
    const mime =
      typeof MediaRecorder !== 'undefined'
        ? pickVoiceMime((m) => MediaRecorder.isTypeSupported(m))
        : null;
    if (!mime || !navigator.mediaDevices?.getUserMedia)
      return setState({ kind: 'error', message: 'unsupported' });
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch {
      return setState({ kind: 'error', message: 'denied' });
    }
    const r = new MediaRecorder(stream.current, {
      mimeType: mime,
      audioBitsPerSecond: VOICE_BITRATE,
    });
    chunks.current = [];
    discard.current = false;
    const startedAt = Date.now();
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      stream.current?.getTracks().forEach((tr) => tr.stop());
      if (discard.current) return setState({ kind: 'idle' });
      void send(
        new Blob(chunks.current, { type: mime.split(';')[0] }),
        (Date.now() - startedAt) / 1000,
      );
    };
    r.start(1000);
    rec.current = r;
    haptic('tap');
    setNow(startedAt);
    setState({ kind: 'recording', startedAt });
  }

  function stop(cancel: boolean) {
    discard.current = cancel;
    if (rec.current?.state === 'recording') rec.current.stop();
  }

  async function send(blob: Blob, secondsRaw: number) {
    const seconds = voiceSeconds(Math.min(secondsRaw, VOICE_MAX_SECONDS));
    if (!co || !seconds || blob.size === 0) return setState({ kind: 'idle' });
    setState({ kind: 'sending' });
    const sub = blob.type.split('/')[1] ?? 'webm';
    const path = `${co}/${conversationId}/${crypto.randomUUID()}.${EXT[sub] ?? 'webm'}`;
    if (!(await uploadPrivate('chat-voice', path, blob)))
      return setState({ kind: 'error', message: navigator.onLine ? 'failed' : 'offline' });
    const res = await commsRpc('chat_send_voice', {
      p_conversation: conversationId,
      p_voice_path: path,
      p_seconds: seconds,
      p_client_id: crypto.randomUUID(),
    });
    if (res.error)
      return setState({
        kind: 'error',
        message: res.error === 'module_disabled' || res.error === 'offline' ? res.error : 'failed',
      });
    haptic('success');
    setState({ kind: 'idle' });
    onSent();
  }

  if (recording)
    return (
      <div
        className="flex flex-1 items-center gap-2"
        role="status"
        aria-live="polite"
        data-busy="recording"
      >
        <button
          type="button"
          onClick={() => stop(true)}
          aria-label={t('cancel')}
          className="inline-flex size-touch-min shrink-0 items-center justify-center rounded-full text-status-blocked hover:bg-bg"
        >
          <Trash2 aria-hidden size={22} />
        </button>
        <span className="inline-flex flex-1 items-center gap-2 rounded-3xl border border-status-blocked bg-status-blocked-subtle px-4 py-3 text-label font-semibold text-status-blocked">
          <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-status-blocked" />
          <Mic aria-hidden size={18} />
          <span className="tabular-nums">{t('recording', { s: Math.floor(elapsed) })}</span>
        </span>
        <button
          type="button"
          onClick={() => stop(false)}
          aria-label={t('stop')}
          className="inline-flex size-touch-min shrink-0 items-center justify-center rounded-full bg-primary text-on-primary"
        >
          <SendHorizontal aria-hidden size={22} className="rtl:-scale-x-100" />
        </button>
      </div>
    );

  return (
    <div className="relative flex flex-col items-end">
      <button
        type="button"
        onClick={() => void start()}
        disabled={disabled || state.kind === 'sending'}
        aria-label={state.kind === 'sending' ? t('sending') : t('record')}
        className={cn(
          'inline-flex size-touch-min shrink-0 items-center justify-center rounded-full bg-primary text-on-primary disabled:bg-border-strong',
          state.kind === 'sending' && 'animate-pulse',
        )}
      >
        <Mic aria-hidden size={22} />
      </button>
      {state.kind === 'error' && (
        <span
          role="alert"
          className="absolute bottom-full mb-2 inline-flex items-center gap-1.5 rounded-lg bg-status-blocked-subtle px-3 py-2 text-caption font-semibold text-status-blocked"
        >
          {state.message === 'denied' ? (
            <MicOff aria-hidden size={14} />
          ) : (
            <TriangleAlert aria-hidden size={14} />
          )}
          {state.message === 'module_disabled' ? t('failed') : t(state.message)}
        </span>
      )}
    </div>
  );
}

/** تشغيل الرسالة الصوتية: مشغّل المتصفح بعنوان مقروء، أو نص انتهاء مدة الحفظ */
export function VoicePlayer({
  path,
  seconds,
  mine,
}: {
  path: string | null;
  seconds: number;
  mine?: boolean;
}) {
  const t = useTranslations('comms.voice');
  const url = useSignedUrl('chat-voice', path);
  if (!path)
    return (
      <span className="inline-flex items-center gap-1.5 text-label italic">
        <MicOff aria-hidden size={16} />
        {t('purged')}
      </span>
    );
  return (
    <span className="flex min-w-56 flex-col gap-1">
      <span
        className={cn(
          'inline-flex items-center gap-1.5 text-caption font-semibold',
          mine ? 'text-on-primary' : 'text-text-secondary',
        )}
      >
        <Mic aria-hidden size={14} />
        {t('label', { s: seconds })}
      </span>
      {url ? (
        <audio
          controls
          preload="none"
          src={url}
          aria-label={t('label', { s: seconds })}
          className="h-10 w-full"
        />
      ) : (
        <span aria-hidden className="h-10 w-full animate-pulse rounded-full bg-bg" />
      )}
    </span>
  );
}
