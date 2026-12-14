'use client';

import { ArrowDown, ArrowUp, ArrowUpDown, Columns3, Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

export interface Column<T> {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** قيمة الترتيب؛ بدونها العمود غير قابل للترتيب. */
  sort?: (row: T) => string | number;
  /** قيمة التصدير CSV. */
  csv?: (row: T) => string | number;
  align?: 'start' | 'end';
  /** أرقام بعرض ثابت. */
  numeric?: boolean;
  defaultHidden?: boolean;
  width?: string;
}

/**
 * جدول الويب (البرومبت §10.6): رأس ثابت، ترتيب، إظهار الأعمدة، عروض محفوظة،
 * إجراءات جماعية، لوح جانبي عند الضغط، وتصدير.
 */
export function DataTable<T>({
  rows,
  columns,
  getId,
  onOpen,
  activeId,
  bulk,
  toolbar,
  storageKey,
  exportName,
  empty,
}: {
  rows: T[];
  columns: Column<T>[];
  getId: (row: T) => string;
  onOpen?: (row: T) => void;
  activeId?: string;
  bulk?: (ids: string[], clear: () => void) => ReactNode;
  toolbar?: ReactNode;
  storageKey: string;
  exportName?: string;
  empty?: ReactNode;
}) {
  const t = useTranslations('console.table');
  const [sort, setSort] = useState<{ id: string; dir: 1 | -1 } | null>(null);
  const [hidden, setHidden] = useState<string[]>(() =>
    columns.filter((c) => c.defaultHidden).map((c) => c.id),
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [menu, setMenu] = useState(false);

  // العرض المحفوظ (الأعمدة الظاهرة) تفضيل محلي لكل مستخدم
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`tick:view:${storageKey}`);
      if (raw) {
        const id = requestAnimationFrame(() => setHidden(JSON.parse(raw) as string[]));
        return () => cancelAnimationFrame(id);
      }
    } catch {
      // بدون تخزين
    }
    return undefined;
  }, [storageKey]);

  const toggleColumn = (id: string) => {
    const next = hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id];
    setHidden(next);
    try {
      localStorage.setItem(`tick:view:${storageKey}`, JSON.stringify(next));
    } catch {
      // بدون تخزين
    }
  };

  const visible = columns.filter((c) => !hidden.includes(c.id));
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col?.sort) return rows;
    return [...rows].sort((a, b) => {
      const x = col.sort!(a);
      const y = col.sort!(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, columns, sort]);

  const exportCsv = () => {
    const cols = columns.filter((c) => c.csv);
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const header = cols.map((c) => esc(typeof c.header === 'string' ? c.header : c.id)).join(',');
    const lines = sorted.map((r) => cols.map((c) => esc(c.csv!(r))).join(','));
    // BOM حتى يفتح Excel العربية بشكل صحيح
    const blob = new Blob(['﻿' + [header, ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${exportName ?? storageKey}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const allIds = sorted.map(getId);
  const allSelected = selected.length > 0 && selected.length === allIds.length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {toolbar}
        <div className="ms-auto flex items-center gap-2">
          <div className="relative">
            <Button
              variant="secondary"
              size="console"
              icon={Columns3}
              aria-expanded={menu}
              onClick={() => setMenu((v) => !v)}
            >
              {t('columns')}
            </Button>
            {menu && (
              <div className="absolute end-0 top-full z-20 mt-1 w-56 rounded-lg border border-border bg-surface-raised p-2 shadow-lg">
                {columns.map((c) => (
                  <label
                    key={c.id}
                    className="flex min-h-touch-compact cursor-pointer items-center gap-2 rounded px-2 text-label hover:bg-bg"
                  >
                    <input
                      type="checkbox"
                      checked={!hidden.includes(c.id)}
                      onChange={() => toggleColumn(c.id)}
                      className="size-4 accent-primary"
                    />
                    {c.header}
                  </label>
                ))}
              </div>
            )}
          </div>
          {exportName && (
            <Button variant="secondary" size="console" icon={Download} onClick={exportCsv}>
              {t('export')}
            </Button>
          )}
        </div>
      </div>

      {bulk && selected.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg bg-primary-subtle px-4 py-2"
          role="status"
        >
          <span className="text-label font-semibold text-primary">
            {t('selected', { count: selected.length })}
          </span>
          {bulk(selected, () => setSelected([]))}
        </div>
      )}

      <div className="max-h-[70vh] overflow-auto rounded-lg border border-border bg-surface">
        <table className="w-full border-collapse text-body">
          <thead className="sticky top-0 z-10 bg-surface shadow-[0_1px_0_var(--color-border)]">
            <tr>
              {bulk && (
                <th className="w-10 px-3">
                  <input
                    type="checkbox"
                    aria-label={t('selectAll')}
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? [] : allIds)}
                    className="size-4 accent-primary"
                  />
                </th>
              )}
              {visible.map((c) => {
                const dir = sort?.id === c.id ? sort.dir : 0;
                const Icon = dir === 1 ? ArrowUp : dir === -1 ? ArrowDown : ArrowUpDown;
                return (
                  <th
                    key={c.id}
                    scope="col"
                    aria-sort={dir === 1 ? 'ascending' : dir === -1 ? 'descending' : undefined}
                    style={{ width: c.width }}
                    className={cn(
                      'whitespace-nowrap px-3 py-2.5 text-caption font-semibold text-text-secondary',
                      c.align === 'end' ? 'text-end' : 'text-start',
                    )}
                  >
                    {c.sort ? (
                      <button
                        type="button"
                        onClick={() =>
                          setSort(
                            dir === 1
                              ? { id: c.id, dir: -1 }
                              : dir === -1
                                ? null
                                : { id: c.id, dir: 1 },
                          )
                        }
                        className="inline-flex items-center gap-1 hover:text-text"
                      >
                        {c.header}
                        <Icon
                          aria-hidden
                          size={14}
                          className={dir ? 'text-primary' : 'opacity-50'}
                        />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 && (
              <tr>
                <td colSpan={visible.length + (bulk ? 1 : 0)}>{empty}</td>
              </tr>
            )}
            {sorted.map((row) => {
              const id = getId(row);
              const isSel = selected.includes(id);
              return (
                <tr
                  key={id}
                  onClick={() => onOpen?.(row)}
                  className={cn(
                    'border-t border-border transition-colors duration-fast',
                    onOpen && 'cursor-pointer hover:bg-bg',
                    (activeId === id || isSel) && 'bg-primary-subtle',
                  )}
                >
                  {bulk && (
                    <td className="px-3" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={t('selectRow')}
                        checked={isSel}
                        onChange={() =>
                          setSelected(isSel ? selected.filter((x) => x !== id) : [...selected, id])
                        }
                        className="size-4 accent-primary"
                      />
                    </td>
                  )}
                  {visible.map((c) => (
                    <td
                      key={c.id}
                      className={cn(
                        'px-3 py-3 align-middle',
                        c.align === 'end' && 'text-end',
                        c.numeric && 'tabular-nums',
                      )}
                    >
                      {c.cell(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
