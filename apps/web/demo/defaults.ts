import type { Company } from './types';

type Base = Omit<Company, 'settings' | 'schedules' | 'escalation' | 'precheckAt'>;

/** إعدادات الشركة والجداول والتصعيد لبيانات العرض. */
export function withDefaults(co: Base): Company {
  const catering = co.pack === 'catering';
  const general = co.pack === 'general';
  const t = (ar: string, en: string) => ({ ar, en });
  const tpl = (id: string) =>
    co.templates.find((x) => x.id === id)?.id ?? co.templates[0]?.id ?? id;
  return {
    ...co,
    precheckAt: '21:00',
    escalation: [
      { afterMinutes: 10, notify: 'supervisor' },
      { afterMinutes: 30, notify: 'branch_manager' },
      { afterMinutes: 60, notify: 'owner' },
    ],
    settings: {
      // الشركة العامة بلا مخزون ولا معدات ولا قراءات: مثال على الوحدات حسب الحاجة
      modules: {
        inventory: !general,
        readiness: true,
        readings: !general,
        attendance: true,
        shifts: true,
        chat: true,
        assets: !general,
        scheduling: true,
      },
      terms:
        catering || general
          ? {}
          : {
              task: t('أمر عمل', 'Work order'),
              warehouse: t('مخزن القطع', 'Parts store'),
              site: t('المحطة', 'Station'),
            },
      customFields: catering
        ? [
            {
              id: 'cf-halal',
              entity: 'item',
              label: t('شهادة حلال', 'Halal certificate'),
              type: 'text',
              reportable: false,
            },
            {
              id: 'cf-allergen',
              entity: 'item',
              label: t('مسببات الحساسية', 'Allergens'),
              type: 'select',
              reportable: true,
            },
          ]
        : [
            {
              id: 'cf-serial',
              entity: 'asset',
              label: t('الرقم التسلسلي', 'Serial number'),
              type: 'text',
              reportable: true,
            },
          ],
      requirementTypes: [
        {
          id: 'rt-material',
          label: t('مواد من المخزون', 'Stock materials'),
          kind: 'material',
          builtIn: true,
        },
        {
          id: 'rt-asset',
          label: t('معدات وأصول', 'Equipment & assets'),
          kind: 'asset',
          builtIn: true,
        },
        {
          id: 'rt-photo',
          label: t('صورة حالة', 'Condition photo'),
          kind: 'condition_photo',
          builtIn: true,
        },
        {
          id: 'rt-person',
          label: t('مؤهلات الشخص', 'Person qualifications'),
          kind: 'person_qualification',
          builtIn: true,
        },
        {
          id: 'rt-permit',
          label: t('تصريح بصلاحية', 'Permit with expiry'),
          kind: 'permit',
          builtIn: true,
        },
        { id: 'rt-site', label: t('فحص موقع', 'Site check'), kind: 'site_check', builtIn: true },
        {
          id: 'rt-pre',
          label: t('مهمة سابقة', 'Predecessor task'),
          kind: 'predecessor',
          builtIn: true,
        },
        ...(catering
          ? []
          : [
              {
                id: 'rt-ppe',
                label: t('معدات الوقاية الشخصية', 'PPE check'),
                kind: 'custom',
                builtIn: false,
              },
            ]),
      ],
      setupDone: general ? ['site', 'template', 'team'] : ['site', 'items', 'template', 'team'],
    },
    // جداول العامة في القاعدة فقط (قوالبها هناك)
    schedules: general
      ? []
      : catering
        ? [
            {
              id: 'sc-1',
              templateId: tpl('tpl-opening'),
              title: t('افتتاح المطبخ', 'Kitchen opening'),
              days: [0, 1, 2, 3, 4, 6],
              time: '06:00',
              size: 1,
              assignment: 'shift',
              paused: false,
              exceptions: [t('رمضان: 13:00', 'Ramadan: 1:00 PM')],
            },
            {
              id: 'sc-2',
              templateId: tpl('tpl-kabsa'),
              title: t('كبسة غداء المخيمات', 'Camp lunch kabsa'),
              days: [0, 1, 2, 3, 4, 5, 6],
              time: '09:30',
              size: 1000,
              assignment: 'rotation',
              paused: false,
              exceptions: [t('يوم عرفة: لا يُولّد', 'Day of Arafah: skipped')],
            },
            {
              id: 'sc-3',
              templateId: tpl('tpl-closing'),
              title: t('إغلاق وتنظيف', 'Closing and cleaning'),
              days: [0, 1, 2, 3, 4, 6],
              time: '23:00',
              size: 1,
              assignment: 'group',
              paused: false,
              exceptions: [],
            },
            {
              id: 'sc-4',
              templateId: tpl('tpl-breakfast'),
              title: t('إفطار مخيم 27', 'Camp 27 breakfast'),
              days: [0, 1, 2, 3, 4, 5, 6],
              time: '04:30',
              size: 600,
              assignment: 'person',
              assigneeId: 'p-agus',
              paused: true,
              exceptions: [],
            },
          ]
        : [
            {
              id: 'sc-f1',
              templateId: tpl('tpl-platform-prep'),
              title: t('تحضير المنصات قبل التشغيل', 'Platform prep before service'),
              days: [0, 1, 2, 3, 4, 5, 6],
              time: '04:45',
              size: 1,
              assignment: 'shift',
              paused: false,
              exceptions: [t('نافذة الصيانة الشهرية', 'Monthly maintenance window')],
            },
          ],
  };
}
