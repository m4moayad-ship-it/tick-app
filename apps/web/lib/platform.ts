import type { BusinessType, HealthJobKey, JobStatus, PlatformCompanyRow } from '@tick/domain';
import { makeXlsx, type Cell, type Sheet } from '@/lib/xlsx';

/** صف من platform_companies() */
export interface PlatformCompany extends PlatformCompanyRow {
  business_type: BusinessType;
  data_access: 'always' | 'on_request';
  access_until: string | null;
  contract_starts: string | null;
  tasks_today: number;
  done_today: number;
}

export type PlatformErrorKey =
  'mfa' | 'notGranted' | 'wrongPassword' | 'tooMany' | 'noPassword' | 'failed';

/** أخطاء دوال المنصة كما ترفعها القاعدة (app.platform_guard وما بعدها) */
export function platformError(e: { code?: string; message?: string } | null): PlatformErrorKey {
  if (!e) return 'failed';
  if (e.message === 'mfa_required') return 'mfa';
  if (e.code === '42501') return 'notGranted';
  return 'failed';
}

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/** قيمة خلية: النص المترجم {ar, en} بلغة الواجهة، والكائنات الأخرى كـ JSON */
function cell(v: Json, locale: string): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (!Array.isArray(v) && typeof v === 'object' && ('ar' in v || 'en' in v)) {
    const o = v as Record<string, Json>;
    return String(o[locale] ?? o.ar ?? o.en ?? '');
  }
  return JSON.stringify(v);
}

/** تصدير platform_export_company(): ورقة لكل جدول، والعناوين أسماء الأعمدة كما هي في القاعدة */
export function companyExportXlsx(data: Record<string, Json[]>, locale: string, rtl: boolean) {
  const sheets: Sheet[] = Object.entries(data).map(([name, rows]) => {
    const list = (rows ?? []) as Array<Record<string, Json>>;
    const cols = [...new Set(list.flatMap((r) => Object.keys(r)))];
    return {
      name,
      rows: [cols, ...list.map((r) => cols.map((c) => cell(r[c] ?? null, locale)))],
    };
  });
  return makeXlsx(sheets, { rtl });
}

/** اسم ملف آمن من اسم الشركة والتاريخ */
export function exportFileName(name: string, day: string) {
  return `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'company'}-${day}.xlsx`;
}

/** حالة أمان دخول اللوحة: أجهزة المصادقة والرموز الاحتياطية المتبقية */
export interface SecurityStatus {
  factors: Array<{ id: string; name: string | null; created_at: string }>;
  codes_left: number;
  codes_created_at: string | null;
}

export type SecurityWarning =
  { kind: 'noCodes' } | { kind: 'fewCodes'; count: number } | { kind: 'oneDevice' };

/** تنبيهات صفحة الأمان والنظرة العامة: لا رموز، رمزان فأقل، جهاز واحد */
export function securityWarnings(s: SecurityStatus): SecurityWarning[] {
  const out: SecurityWarning[] = [];
  if (s.codes_left === 0) out.push({ kind: 'noCodes' });
  else if (s.codes_left <= 2) out.push({ kind: 'fewCodes', count: s.codes_left });
  if (s.factors.length < 2) out.push({ kind: 'oneDevice' });
  return out;
}

/** صحة النظام: من public.platform_system_health */
export interface SystemHealth {
  checked_at: string;
  jobs: Array<{
    key: HealthJobKey;
    source: 'cron' | 'beat';
    late_minutes: number;
    status: JobStatus;
    last_ok_at: string | null;
    last_failed_at: string | null;
    error: string | null;
  }>;
  usage: { db_bytes: number; db_limit: number; files_bytes: number; files_limit: number };
}
