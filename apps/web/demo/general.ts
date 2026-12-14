import type { BaseCompany, LocalizedText, Person } from './types';

/**
 * شركة العرض الثالثة: خدمات عامة — مقر إداري ومستودع توزيع.
 * اسم خيالي. بياناتها الحقيقية (القوالب والمهام وسلسلة اليوم) في القاعدة من supabase/seed/demo.sql؛
 * هنا الأشخاص والمواقع فقط لشاشة "ادخل كـ…".
 */
const t = (ar: string, en: string): LocalizedText => ({ ar, en });
const OFFICE = 'site-office';
const DEPOT = 'site-hub';

const person = (
  id: string,
  name: LocalizedText,
  role: Person['role'],
  locale: Person['locale'],
  siteId: string,
  title: LocalizedText,
): Person => ({ id, name, role, locale, siteId, title, documents: [], onShift: true });

export function createGeneral(): BaseCompany {
  return {
    id: 'co-general',
    name: t('رِفاد للخدمات العامة', 'Rifad General Services'),
    pack: 'general',
    sites: [
      {
        id: OFFICE,
        name: t('المقر الرئيسي', 'Head office'),
        kind: 'office',
        geofence: { lat: 21.54, lng: 39.17, radiusM: 120 },
      },
      {
        id: DEPOT,
        name: t('مستودع التوزيع', 'Distribution hub'),
        kind: 'depot',
        geofence: { lat: 21.5, lng: 39.24, radiusM: 250 },
      },
    ],
    departments: [
      { id: 'dep-receive', name: t('الاستلام والفرز', 'Receiving & sorting') },
      { id: 'dep-delivery', name: t('التوصيل', 'Delivery') },
      { id: 'dep-admin', name: t('الإدارة', 'Administration') },
    ],
    people: [
      person(
        'g-owner',
        t('هشام الجهني', 'Hisham Al-Juhani'),
        'owner',
        'ar',
        OFFICE,
        t('المدير العام', 'General manager'),
      ),
      person(
        'g-manager',
        t('لمى الحربي', 'Lama Al-Harbi'),
        'branch_manager',
        'ar',
        DEPOT,
        t('مديرة العمليات', 'Operations manager'),
      ),
      person(
        'g-super',
        t('أنس الرشيدي', 'Anas Al-Rashidi'),
        'supervisor',
        'ar',
        DEPOT,
        t('مشرف المستودع', 'Hub supervisor'),
      ),
      person(
        'g-irfan',
        t('عرفان أحمد', 'Irfan Ahmed'),
        'worker',
        'ur',
        DEPOT,
        t('مسؤول الفرز', 'Sorting lead'),
      ),
      person(
        'g-dewi',
        t('ديوي ليستاري', 'Dewi Lestari'),
        'worker',
        'id',
        DEPOT,
        t('منسقة التوصيل', 'Delivery coordinator'),
      ),
      person(
        'g-sami',
        t('سامي العمري', 'Sami Al-Omari'),
        'worker',
        'ar',
        OFFICE,
        t('منسق إداري', 'Office coordinator'),
      ),
      person(
        'g-audit',
        t('منيرة القرني', 'Munira Al-Qarni'),
        'auditor',
        'ar',
        OFFICE,
        t('مدققة الجودة', 'Quality auditor'),
      ),
    ],
    items: [],
    warehouses: [],
    assets: [],
    templates: [],
    tasks: [],
    shortages: [],
    conversations: [],
    messages: [],
    attendance: [],
    audit: [],
    readingsOutOfRange: [],
  };
}
