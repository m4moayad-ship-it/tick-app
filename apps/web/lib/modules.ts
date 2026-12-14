'use client';

import { normalizeModules, type ModuleKey, type Modules } from '@tick/domain';
import { useSession } from '@/components/session-provider';
import { useCompany } from '@/demo/store';

/**
 * وحدات الشركة: من إعدادات الشركة في القاعدة، وإلا من بيانات العرض.
 * الوحدة المطفأة تختفي من القوائم والبحث، وصفحتها تعرض أنها مطفأة، ودوالها في القاعدة ترفض.
 */
export function useModules(): Modules {
  const { session } = useSession();
  const co = useCompany();
  return normalizeModules(
    (session?.settings?.modules as Record<string, unknown> | undefined) ?? co.settings.modules,
  );
}

/** الصفحات التابعة لوحدة: فتحها بالرابط المباشر والوحدة مطفأة يعرض رسالة بدل المحتوى. */
const ROUTE_MODULES: Array<[string, ModuleKey]> = [
  ['/console/inventory', 'inventory'],
  ['/console/assets', 'assets'],
  ['/console/attendance', 'attendance'],
  ['/console/schedules', 'scheduling'],
  ['/m/inventory', 'inventory'],
  ['/m/requests', 'readiness'],
  ['/m/assets', 'assets'],
  ['/m/attendance', 'attendance'],
  ['/m/chat', 'chat'],
  ['/m/shift', 'shifts'],
  ['/m/field', 'shifts'],
];

export function routeModule(pathname: string): ModuleKey | null {
  return ROUTE_MODULES.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? null;
}
