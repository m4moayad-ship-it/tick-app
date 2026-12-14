'use client';

import type { Locale } from '@tick/i18n';
import { Check, Mail, Phone, UserPlus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Avatar, Card } from '@/components/ui/primitives';
import { lt, type LocalizedText } from '@/demo/types';
import { useFmt } from '@/lib/format';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useDb } from '@/lib/use-db';

interface JoinRequest {
  id: string;
  full_name: unknown;
  job_title: string | null;
  email: string;
  phone: string | null;
  site_name: unknown;
  role_id: string;
  role_name: unknown;
  created_at: string;
}

/**
 * طلبات الانضمام برمز الفريق: المشرف يقبل في موقعه، ومن يدير الموظفين في كل المواقع
 * ويستطيع تغيير الدور عند القبول. لا يظهر شيء إن لم توجد طلبات أو لم يملك الشخص الصلاحية.
 */
export function JoinRequests({
  roles,
  surface,
}: {
  /** أدوار يختار منها من يدير الموظفين (بدونها يُقبل الطلب بدوره المحدد في الرمز) */
  roles?: Array<{ id: string; key: string; name: unknown }>;
  surface: 'field' | 'console';
}) {
  const t = useTranslations('joinRequests');
  const locale = useLocale() as Locale;
  const fmt = useFmt();
  const list = useDb<JoinRequest[]>(
    'join-requests',
    (db) => db.rpc('company_join_requests') as never,
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [role, setRole] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<'failed' | 'seatLimit' | null>(null);

  if (!list.data?.length) return null;

  const decide = async (r: JoinRequest, approve: boolean) => {
    setBusy(r.id + approve);
    setFailed(null);
    const { error } = await supabaseBrowser().rpc('join_request_decide', {
      p_request: r.id,
      p_approve: approve,
      p_role: approve && role[r.id] && role[r.id] !== r.role_id ? role[r.id] : undefined,
    });
    setBusy(null);
    if (error) setFailed(error.code === '54000' ? 'seatLimit' : 'failed');
    list.reload();
  };

  return (
    <section aria-labelledby="join-requests" className="flex flex-col gap-3">
      <h2 id="join-requests" className="inline-flex items-center gap-2 text-h3 font-bold">
        <UserPlus aria-hidden size={22} className="text-primary" />
        {t('title', { count: list.data.length })}
      </h2>
      {failed && (
        <p role="alert" className="text-label font-semibold text-status-blocked">
          {t(failed)}
        </p>
      )}
      <ul className={surface === 'console' ? 'grid gap-3 md:grid-cols-2' : 'flex flex-col gap-3'}>
        {list.data.map((r) => {
          const name = lt(r.full_name as LocalizedText, locale);
          return (
            <li key={r.id}>
              <Card className="flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={name} size={44} />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-label font-semibold">{name}</span>
                    {r.job_title && (
                      <span className="truncate text-caption text-text-secondary">
                        {r.job_title}
                      </span>
                    )}
                    <span className="text-caption text-text-tertiary">
                      {t('asked', {
                        site: lt(r.site_name as LocalizedText, locale),
                        date: fmt.date(r.created_at),
                        time: fmt.time(r.created_at),
                      })}
                    </span>
                  </div>
                </div>
                <p className="inline-flex items-center gap-2 text-caption" dir="ltr">
                  <Mail aria-hidden size={16} className="shrink-0 text-text-secondary" />
                  {r.email}
                </p>
                {r.phone && (
                  <p className="inline-flex items-center gap-2 text-caption" dir="ltr">
                    <Phone aria-hidden size={16} className="shrink-0 text-text-secondary" />
                    {r.phone}
                  </p>
                )}
                {roles ? (
                  <label className="flex flex-col gap-1 text-label font-semibold">
                    {t('role')}
                    <select
                      value={role[r.id] ?? r.role_id}
                      onChange={(e) => setRole({ ...role, [r.id]: e.target.value })}
                      className="min-h-touch-console rounded-lg border border-border-input bg-surface px-3 font-normal"
                    >
                      {roles
                        .filter((x) => x.key !== 'owner')
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {lt(x.name as LocalizedText, locale)}
                          </option>
                        ))}
                    </select>
                  </label>
                ) : (
                  <p className="text-caption text-text-secondary">
                    {t('asRole', { role: lt(r.role_name as LocalizedText, locale) })}
                  </p>
                )}
                <div className="flex gap-2">
                  <Button
                    size={surface === 'console' ? 'console' : 'field'}
                    icon={Check}
                    fullWidth
                    loading={busy === r.id + true}
                    onClick={() => decide(r, true)}
                  >
                    {t('approve')}
                  </Button>
                  <Button
                    size={surface === 'console' ? 'console' : 'field'}
                    variant="secondary"
                    icon={X}
                    loading={busy === r.id + false}
                    onClick={() => decide(r, false)}
                  >
                    {t('reject')}
                  </Button>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
