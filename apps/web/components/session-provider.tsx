'use client';

import type { Tables } from '@tick/db-types';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { demo, type Pack } from '@/demo/store';
import {
  clearDeviceCache,
  readSessionCache,
  setDeviceUser,
  writeSessionCache,
} from '@/lib/offline/cache';
import { decodeClaims, type TickClaims } from '@/lib/supabase/claims';
import { supabaseBrowser } from '@/lib/supabase/client';

export type MembershipRow = Tables<'memberships'> & {
  sites: Pick<Tables<'sites'>, 'name'>;
  roles: Pick<Tables<'roles'>, 'key' | 'name'>;
  companies: Pick<Tables<'companies'>, 'name' | 'is_demo' | 'pack'>;
};

export interface Session {
  claims: TickClaims;
  profile: Tables<'profiles'>;
  memberships: MembershipRow[];
  company: Pick<Tables<'companies'>, 'id' | 'name' | 'is_demo' | 'pack'> | null;
  /** الوحدات والمصطلحات والشعار للشركة النشطة. */
  settings: Tables<'company_settings'> | null;
  isDemo: boolean;
}

interface SessionState {
  session: Session | null;
  loading: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<SessionState>({ session: null, loading: true, reload: async () => {} });

/**
 * الجلسة الحقيقية: الملف الشخصي والعضويات والشركة النشطة من Supabase.
 * في شركات العرض نزامن مخزن العرض مع الحساب الذي دخل (الشركة والشخص)، فبقية الشاشات تعمل كما هي.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const supabase = supabaseBrowser();
    const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
    const claims = data.session ? decodeClaims(data.session.access_token) : null;
    // بلا اتصال: آخر جلسة محفوظة في الجهاز لنفس الشخص، فتفتح الشاشات من نسختها المحلية
    const cached = await readSessionCache<Session>();
    const applyCached = (s: Session) => {
      if (s.isDemo && s.company) {
        demo.setPack(s.company.pack as Pack);
        if (s.claims.app_metadata?.demo_person) demo.setViewer(s.claims.app_metadata.demo_person);
      }
      setSession(s);
      setLoading(false);
    };
    if (!claims) {
      if (!navigator.onLine && cached) return applyCached(cached);
      setSession(null);
      setLoading(false);
      return;
    }
    if (!navigator.onLine && cached?.claims.sub === claims.sub) return applyCached(cached);
    const [{ data: profile }, { data: memberships }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', claims.sub).single(),
      supabase
        .from('memberships')
        .select('*, sites(name), roles(key, name), companies(name, is_demo, pack)')
        .eq('user_id', claims.sub)
        .eq('active', true)
        .order('created_at'),
    ]);
    const rows = (memberships ?? []) as MembershipRow[];
    const active = rows.find((m) => m.id === claims.membership_id);
    // زيارة مسؤول المنصة: الشركة من الرمز، بلا عضوية
    const visited =
      !active && claims.platform_visit && claims.company_id
        ? (
            await supabase
              .from('companies')
              .select('id, name, is_demo, pack')
              .eq('id', claims.company_id)
              .maybeSingle()
          ).data
        : null;
    const company = active ? { id: active.company_id, ...active.companies } : visited;
    const { data: settings } = company
      ? await supabase
          .from('company_settings')
          .select('*')
          .eq('company_id', company.id)
          .maybeSingle()
      : { data: null };
    if (company?.is_demo) {
      demo.setPack(company.pack as Pack);
      if (claims.app_metadata?.demo_person) demo.setViewer(claims.app_metadata.demo_person);
    }
    if (profile) {
      const next: Session = {
        claims,
        profile,
        memberships: rows,
        company,
        settings: settings ?? null,
        isDemo: Boolean(company?.is_demo),
      };
      setSession(next);
      await setDeviceUser(claims.sub);
      void writeSessionCache(next);
    } else if (cached?.claims.sub === claims.sub) {
      // انقطع الاتصال أثناء التحميل
      return applyCached(cached);
    }
    setLoading(false);
    // البنّاء لا يُرسل إلا عند then/await
    void supabase.rpc('touch_device').then(() => undefined);
  }, []);

  useEffect(() => {
    const id = setTimeout(reload, 0);
    const { data: sub } = supabaseBrowser().auth.onAuthStateChange((event) => {
      // الخروج يمسح نسخة الجهاز (الصندوق الصادر يبقى لصاحبه ويُرسل حين يدخل)
      if (event === 'SIGNED_OUT') void clearDeviceCache().then(() => setDeviceUser(null));
      if (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'SIGNED_OUT')
        void reload();
    });
    return () => {
      clearTimeout(id);
      sub.subscription.unsubscribe();
    };
  }, [reload]);

  return <Ctx.Provider value={{ session, loading, reload }}>{children}</Ctx.Provider>;
}

export function useSession() {
  return useContext(Ctx);
}
