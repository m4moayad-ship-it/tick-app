/** المطالبات التي يضيفها خطاف الجلسة (supabase/migrations/..._security.sql). */
export interface TickClaims {
  sub: string;
  session_id?: string;
  company_id?: string;
  membership_id?: string;
  site_id?: string;
  app_role?:
    'owner' | 'branch_manager' | 'supervisor' | 'worker' | 'warehouse_keeper' | 'auditor' | string;
  app_metadata?: { demo_person?: string };
  /** مسؤول المنصة، وزيارته لشركة */
  platform_admin?: boolean;
  platform_visit?: boolean;
}

/** يقرأ حمولة JWT بدون التحقق من التوقيع (التحقق يحصل في Supabase عند كل استعلام). */
export function decodeClaims(accessToken: string): TickClaims | null {
  const part = accessToken.split('.')[1];
  if (!part) return null;
  try {
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(decodeURIComponent(escape(json))) as TickClaims;
  } catch {
    return null;
  }
}
