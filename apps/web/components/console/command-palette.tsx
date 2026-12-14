'use client';

import { LOCALES, LOCALE_META, type Locale } from '@tick/i18n';
import {
  BarChart3,
  Boxes,
  ClipboardList,
  CornerDownLeft,
  FileStack,
  Languages,
  MapPin,
  MonitorPlay,
  Moon,
  Search,
  Sun,
  UserRound,
} from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSession } from '@/components/session-provider';
import { lt, type LocalizedText } from '@/demo/types';
import { usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { setPreferences } from '@/lib/preferences';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useModules } from '@/lib/modules';
import { CONSOLE_NAV } from './console-shell';

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: typeof Search;
  run: () => void;
}

/** لوحة الأوامر (Ctrl/Cmd + K): بحث في الصفحات والمهام وإجراءات سريعة (البرومبت §3). */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations('console');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const { session } = useSession();
  const modules = useModules();
  const co = session?.company?.id ?? null;
  const [found, setFound] = useState<Command[]>([]);
  const ref = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => {
      router.push(href);
      onClose();
    };
    return [
      ...CONSOLE_NAV.filter((n) => !n.module || modules[n.module]).map((n) => ({
        id: n.key,
        label: t(`nav.${n.key}`),
        hint: t('palette.page'),
        icon: n.icon,
        run: go(n.href),
      })),
      {
        id: 'tv',
        label: t('tv.open'),
        hint: t('palette.action'),
        icon: MonitorPlay,
        run: () => (window.open(`/${locale}/tv`, '_blank'), onClose()),
      },
      {
        id: 'reports',
        label: t('palette.openReports'),
        hint: t('palette.action'),
        icon: BarChart3,
        run: go('/console/reports'),
      },
      {
        id: 'light',
        label: t('palette.light'),
        icon: Sun,
        run: () => (setPreferences({ theme: 'light' }), onClose()),
      },
      {
        id: 'dark',
        label: t('palette.dark'),
        icon: Moon,
        run: () => (setPreferences({ theme: 'dark' }), onClose()),
      },
      ...LOCALES.filter((l) => l !== locale).map((l) => ({
        id: `lang-${l}`,
        label: `${t('palette.language')}: ${LOCALE_META[l].nativeName}`,
        icon: Languages,
        run: () => {
          router.replace(pathname, { locale: l });
          onClose();
        },
      })),
    ];
  }, [locale, modules, onClose, pathname, router, t]);

  // البحث في القاعدة (RLS): المهام، القوالب، الأشخاص، الأصناف، المواقع — بعد توقف الكتابة
  useEffect(() => {
    const term = q
      .trim()
      .replace(/[,()*%\\]/g, ' ')
      .trim();
    if (!co || term.length < 2) return;
    let cancelled = false;
    const id = setTimeout(async () => {
      const db = supabaseBrowser();
      const like = `%${term}%`;
      const name = (col: string) => `${col}->>ar.ilike.${like},${col}->>en.ilike.${like}`;
      const [tasks, tpls, people, items, sites] = await Promise.all([
        db
          .from('tasks')
          .select('id, code, title')
          .eq('company_id', co)
          .or(`code.ilike.${like},${name('title')}`)
          .order('due_at', { ascending: false })
          .limit(6),
        db.from('templates').select('id, name').eq('company_id', co).or(name('name')).limit(4),
        db
          .from('profiles')
          .select('id, full_name, phone')
          .or(`${name('full_name')},phone.ilike.${like}`)
          .limit(4),
        db
          .from('items')
          .select('id, name, sku')
          .eq('company_id', co)
          .or(`${name('name')},sku.ilike.${like}`)
          .limit(4),
        db.from('sites').select('id, name').eq('company_id', co).or(name('name')).limit(3),
      ]);
      if (cancelled) return;
      const go = (href: string) => () => {
        router.push(href);
        onClose();
      };
      const txt = (v: unknown) => lt(v as LocalizedText, locale);
      setFound([
        ...(tasks.data ?? []).map((x) => ({
          id: `t-${x.id}`,
          label: `${x.code} · ${txt(x.title)}`,
          hint: t('palette.task'),
          icon: ClipboardList,
          run: go(`/console/tasks?task=${x.id}`),
        })),
        ...(tpls.data ?? []).map((x) => ({
          id: `tp-${x.id}`,
          label: txt(x.name),
          hint: t('palette.template'),
          icon: FileStack,
          run: go(`/console/templates/${x.id}`),
        })),
        ...(people.data ?? []).map((x) => ({
          id: `p-${x.id}`,
          label: txt(x.full_name),
          hint: t('palette.person'),
          icon: UserRound,
          run: go('/console/people'),
        })),
        ...(items.data ?? []).map((x) => ({
          id: `i-${x.id}`,
          label: txt(x.name),
          hint: t('palette.item'),
          icon: Boxes,
          run: go('/console/inventory'),
        })),
        ...(sites.data ?? []).map((x) => ({
          id: `s-${x.id}`,
          label: txt(x.name),
          hint: t('palette.site'),
          icon: MapPin,
          run: go('/console/site'),
        })),
      ]);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [q, co, locale, onClose, router, t]);

  const shown = [
    ...commands
      .filter((c) => !q || c.label.toLowerCase().includes(q.toLowerCase()))
      .slice(0, q ? 6 : 12),
    ...(q.trim().length >= 2 ? found : []),
  ];

  return (
    <dialog
      ref={ref}
      onClose={() => {
        setQ('');
        onClose();
      }}
      aria-label={t('palette.title')}
      onClick={(e) => e.target === ref.current && onClose()}
      className="mx-auto mt-[12vh] w-full max-w-xl overflow-hidden rounded-xl border border-border bg-surface-raised p-0 text-text shadow-lg backdrop:bg-text/40"
    >
      <div className="flex items-center gap-3 border-b border-border px-4">
        <Search aria-hidden size={20} className="text-text-tertiary" />
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setActive((i) => Math.min(i + 1, shown.length - 1));
            if (e.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
            if (e.key === 'Enter') shown[active]?.run();
          }}
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={shown[active] ? `cmd-${shown[active].id}` : undefined}
          placeholder={t('searchPlaceholder')}
          className="h-14 flex-1 bg-transparent text-body outline-none"
        />
      </div>
      <ul id="palette-list" role="listbox" className="max-h-96 overflow-y-auto p-2">
        {shown.length === 0 && (
          <li className="p-6 text-center text-body text-text-secondary">{t('palette.empty')}</li>
        )}
        {shown.map((c, i) => (
          <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === active}>
            <button
              type="button"
              onMouseEnter={() => setActive(i)}
              onClick={c.run}
              className={cn(
                'flex min-h-touch-console w-full items-center gap-3 rounded-lg px-3 text-start text-label',
                i === active && 'bg-primary-subtle text-primary',
              )}
            >
              <c.icon aria-hidden size={18} />
              <span className="flex-1 truncate font-semibold">{c.label}</span>
              {c.hint && <span className="text-caption text-text-tertiary">{c.hint}</span>}
              {i === active && (
                <CornerDownLeft aria-hidden size={16} className="rtl:-scale-x-100" />
              )}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
