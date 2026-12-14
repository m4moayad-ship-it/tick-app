import type { FormField } from '@tick/domain';

/**
 * حزم القطاعات: القطاع الجديد = بيانات بلا كود.
 * التثبيت يضيف هذه القوالب منشورة لشركة الشخص (عبر دوال القوالب نفسها)، ثم تُعدّل كأي قالب.
 * المتطلبات هنا صورة حالة وفحص موقع فقط؛ المواد والمعدات تُربط بأصناف الشركة بعد التثبيت.
 */
type T = { ar: string; en: string };
export interface PackStep {
  title: T;
  instructions?: T;
  needs_photo?: boolean;
  photo_hint?: T;
  expected_minutes: number;
  media_icon?:
    | 'pot'
    | 'rice'
    | 'meat'
    | 'thermometer'
    | 'box'
    | 'truck'
    | 'handover'
    | 'clean'
    | 'checklist'
    | 'tool';
  form?: FormField[];
}
export interface PackTemplate {
  name: T;
  expected_minutes: number;
  size_unit?: T;
  default_size?: number;
  needs_final_photo?: boolean;
  requirements?: Array<{ kind: 'condition_photo' | 'site_check'; label: T }>;
  steps: PackStep[];
}
export type PackId =
  'catering' | 'field_ops' | 'facilities' | 'offices' | 'software' | 'logistics' | 'stations';

/** سلسلة يومية تأتي مع الحزمة: مراحلها بأرقام قوالب الحزمة بالترتيب. */
export interface PackChain {
  name: T;
  stages: number[];
}

const check = (id: string, ar: string, en: string) => ({ id, label: { ar, en } });

export const PACK_TEMPLATES: Record<PackId, PackTemplate[]> = {
  catering: [
    {
      name: { ar: 'فحص حرارة الثلاجات', en: 'Fridge temperature check' },
      expected_minutes: 15,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'اقرأ حرارة الثلاجات', en: 'Read the fridge temperatures' },
          instructions: {
            ar: 'افتح كل ثلاجة لثوانٍ واقرأ المقياس الداخلي.',
            en: 'Open each fridge briefly and read the inside thermometer.',
          },
          expected_minutes: 10,
          media_icon: 'thermometer',
          needs_photo: true,
          photo_hint: { ar: 'صوّر المقياس بوضوح', en: 'Photograph the thermometer clearly' },
          form: [
            {
              id: 'fridge_1',
              type: 'number',
              label: { ar: 'ثلاجة 1', en: 'Fridge 1' },
              unit: '°C',
              min: 0,
              max: 5,
            },
            {
              id: 'fridge_2',
              type: 'number',
              label: { ar: 'ثلاجة 2', en: 'Fridge 2' },
              unit: '°C',
              min: 0,
              max: 5,
            },
            {
              id: 'freezer',
              type: 'number',
              label: { ar: 'المجمّد', en: 'Freezer' },
              unit: '°C',
              min: -25,
              max: -18,
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'افتتاح المطبخ', en: 'Kitchen opening' },
      expected_minutes: 20,
      requirements: [
        { kind: 'site_check', label: { ar: 'المطبخ نظيف وجاهز', en: 'Kitchen clean and ready' } },
      ],
      steps: [
        {
          title: { ar: 'جولة السلامة', en: 'Safety walk' },
          expected_minutes: 10,
          media_icon: 'checklist',
          form: [
            {
              id: 'safety',
              type: 'checklist',
              label: { ar: 'تحقق من', en: 'Check' },
              items: [
                check('gas', 'الغاز بلا تسرب', 'No gas leak'),
                check('extinguisher', 'الطفاية في مكانها', 'Extinguisher in place'),
                check('handwash', 'مغسلة اليدين بصابون', 'Hand-wash sink stocked'),
              ],
            },
          ],
        },
        {
          title: { ar: 'شغّل المعدات', en: 'Switch on the equipment' },
          expected_minutes: 10,
          media_icon: 'pot',
          needs_photo: true,
        },
      ],
    },
    {
      name: { ar: 'تسليم وجبات بتوقيع', en: 'Meal delivery with signature' },
      expected_minutes: 30,
      size_unit: { ar: 'وجبة', en: 'meal' },
      default_size: 100,
      steps: [
        {
          title: { ar: 'حمّل الصناديق', en: 'Load the boxes' },
          expected_minutes: 10,
          media_icon: 'box',
          needs_photo: true,
        },
        {
          title: { ar: 'سلّم واطلب التوقيع', en: 'Hand over and get a signature' },
          expected_minutes: 15,
          media_icon: 'handover',
          form: [
            {
              id: 'count',
              type: 'number',
              label: { ar: 'عدد الوجبات المسلّمة', en: 'Meals handed over' },
              min: 0,
            },
            {
              id: 'meal_temp',
              type: 'number',
              label: { ar: 'حرارة الوجبة', en: 'Meal temperature' },
              unit: '°C',
              min: 63,
            },
            {
              id: 'receiver',
              type: 'signature',
              label: { ar: 'توقيع المستلم', en: "Receiver's signature" },
            },
          ],
        },
      ],
    },
  ],
  field_ops: [
    {
      name: { ar: 'تصريح عمل', en: 'Permit to work' },
      expected_minutes: 15,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'عزل الطاقة ومعدات الوقاية', en: 'Isolation and PPE' },
          expected_minutes: 10,
          media_icon: 'checklist',
          form: [
            {
              id: 'ppe',
              type: 'checklist',
              label: { ar: 'تحقق من', en: 'Check' },
              items: [
                check('helmet', 'خوذة', 'Helmet'),
                check('vest', 'سترة عاكسة', 'Hi-vis vest'),
                check('isolation', 'الطاقة معزولة ومقفلة', 'Power isolated and locked out'),
              ],
            },
            {
              id: 'supervisor',
              type: 'signature',
              label: { ar: 'توقيع المشرف', en: "Supervisor's signature" },
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'صيانة وقائية شهرية', en: 'Monthly preventive maintenance' },
      expected_minutes: 60,
      requirements: [
        {
          kind: 'condition_photo',
          label: { ar: 'صورة المعدة قبل البدء', en: 'Photo of the equipment before starting' },
        },
      ],
      steps: [
        {
          title: { ar: 'افحص وشحّم', en: 'Inspect and lubricate' },
          expected_minutes: 30,
          media_icon: 'tool',
          needs_photo: true,
        },
        {
          title: { ar: 'سجّل القراءات', en: 'Record the readings' },
          expected_minutes: 15,
          media_icon: 'checklist',
          form: [
            {
              id: 'vibration',
              type: 'number',
              label: { ar: 'الاهتزاز', en: 'Vibration' },
              unit: 'mm/s',
              min: 0,
              max: 7,
            },
            {
              id: 'motor_temp',
              type: 'number',
              label: { ar: 'حرارة المحرك', en: 'Motor temperature' },
              unit: '°C',
              min: 0,
              max: 80,
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'استلام وتسليم المناوبة', en: 'Shift handover' },
      expected_minutes: 15,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'سجّل حالة الموقع', en: 'Record the site status' },
          expected_minutes: 10,
          media_icon: 'handover',
          form: [
            {
              id: 'notes',
              type: 'text',
              label: { ar: 'ملاحظات للمناوبة التالية', en: 'Notes for the next shift' },
              required: false,
            },
            {
              id: 'incoming',
              type: 'signature',
              label: { ar: 'توقيع المستلم', en: 'Incoming signature' },
            },
          ],
        },
      ],
    },
  ],
  facilities: [
    {
      name: { ar: 'جولة نظافة', en: 'Cleaning round' },
      expected_minutes: 40,
      steps: [
        {
          title: { ar: 'المدخل والاستقبال', en: 'Entrance and reception' },
          expected_minutes: 10,
          media_icon: 'clean',
          needs_photo: true,
          photo_hint: { ar: 'صورة عامة بعد التنظيف', en: 'Wide photo after cleaning' },
        },
        {
          title: { ar: 'الممرات', en: 'Corridors' },
          expected_minutes: 15,
          media_icon: 'clean',
          needs_photo: true,
        },
        {
          title: { ar: 'غرف الاجتماعات', en: 'Meeting rooms' },
          expected_minutes: 15,
          media_icon: 'clean',
          needs_photo: true,
        },
      ],
    },
    {
      name: { ar: 'فحص دورات المياه', en: 'Washroom check' },
      expected_minutes: 10,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'افحص وصوّر', en: 'Check and photograph' },
          expected_minutes: 10,
          media_icon: 'checklist',
          needs_photo: true,
          form: [
            {
              id: 'washroom',
              type: 'checklist',
              label: { ar: 'متوفر ونظيف', en: 'Stocked and clean' },
              items: [
                check('soap', 'صابون', 'Soap'),
                check('paper', 'مناديل', 'Paper towels'),
                check('floor', 'الأرضية جافة', 'Floor dry'),
                check('smell', 'بلا رائحة', 'No odour'),
              ],
            },
            {
              id: 'state',
              type: 'select',
              label: { ar: 'الحالة العامة', en: 'Overall state' },
              options: [
                check('good', 'جيدة', 'Good'),
                check('fair', 'مقبولة', 'Fair'),
                check('poor', 'تحتاج تنظيفاً', 'Needs cleaning'),
              ],
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'تعبئة المستهلكات', en: 'Consumables refill' },
      expected_minutes: 20,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'عبّئ وسجّل الكميات', en: 'Refill and record quantities' },
          expected_minutes: 20,
          media_icon: 'box',
          form: [
            { id: 'soap_l', type: 'number', label: { ar: 'صابون', en: 'Soap' }, unit: 'L', min: 0 },
            {
              id: 'paper_packs',
              type: 'number',
              label: { ar: 'رزم مناديل', en: 'Paper towel packs' },
              min: 0,
            },
            { id: 'bags', type: 'number', label: { ar: 'أكياس نفايات', en: 'Bin bags' }, min: 0 },
          ],
        },
      ],
    },
    {
      name: { ar: 'تنظيف عميق أسبوعي', en: 'Weekly deep clean' },
      expected_minutes: 120,
      requirements: [
        {
          kind: 'site_check',
          label: { ar: 'المنطقة مغلقة بلافتة', en: 'Area closed off with a sign' },
        },
      ],
      steps: [
        {
          title: { ar: 'أزل الأثاث المتحرك', en: 'Move the loose furniture' },
          expected_minutes: 20,
          media_icon: 'clean',
        },
        {
          title: { ar: 'نظّف الأرضيات بالآلة', en: 'Machine-clean the floors' },
          expected_minutes: 60,
          media_icon: 'clean',
          needs_photo: true,
        },
        {
          title: { ar: 'أعد الترتيب وافتح المنطقة', en: 'Put back and reopen the area' },
          expected_minutes: 20,
          media_icon: 'checklist',
          needs_photo: true,
        },
      ],
    },
  ],
  offices: [
    {
      name: { ar: 'متابعة يومية للفريق', en: 'Daily team follow-up' },
      expected_minutes: 15,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'راجع مهام اليوم وأولوياتها', en: "Review today's tasks and priorities" },
          expected_minutes: 10,
          media_icon: 'checklist',
          form: [
            {
              id: 'review',
              type: 'checklist',
              label: { ar: 'تمت مراجعة', en: 'Reviewed' },
              items: [
                check('inbox', 'الطلبات الواردة', 'Incoming requests'),
                check('due', 'المستحق اليوم', 'Due today'),
                check('late', 'المتأخر من أمس', "Yesterday's late items"),
              ],
            },
          ],
        },
        {
          title: { ar: 'سجّل ما يعيق العمل', en: 'Note what is holding work up' },
          expected_minutes: 5,
          media_icon: 'checklist',
          form: [
            {
              id: 'blockers',
              type: 'text',
              label: { ar: 'العوائق (إن وجدت)', en: 'Blockers (if any)' },
              required: false,
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'طلب واعتماد', en: 'Request and approval' },
      expected_minutes: 30,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'جهّز الطلب ومرفقاته', en: 'Prepare the request and attachments' },
          expected_minutes: 20,
          media_icon: 'box',
          needs_photo: true,
          photo_hint: { ar: 'صوّر المستند الموقّع', en: 'Photograph the signed document' },
        },
        {
          title: { ar: 'سلّمه للمعتمد', en: 'Hand it to the approver' },
          expected_minutes: 10,
          media_icon: 'handover',
          form: [
            {
              id: 'approver_sign',
              type: 'signature',
              label: { ar: 'توقيع الاستلام', en: 'Receipt signature' },
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'تجهيز اجتماع', en: 'Meeting preparation' },
      expected_minutes: 30,
      requirements: [{ kind: 'site_check', label: { ar: 'القاعة محجوزة', en: 'Room booked' } }],
      steps: [
        {
          title: { ar: 'جهّز القاعة والعرض', en: 'Set up the room and screen' },
          expected_minutes: 20,
          media_icon: 'checklist',
          form: [
            {
              id: 'room',
              type: 'checklist',
              label: { ar: 'جاهز', en: 'Ready' },
              items: [
                check('screen', 'الشاشة تعمل', 'Screen works'),
                check('agenda', 'جدول الأعمال مطبوع', 'Agenda printed'),
                check('water', 'الماء والضيافة', 'Water and refreshments'),
              ],
            },
          ],
        },
        {
          title: { ar: 'صوّر القاعة جاهزة', en: 'Photograph the ready room' },
          expected_minutes: 5,
          media_icon: 'checklist',
          needs_photo: true,
        },
      ],
    },
    {
      name: { ar: 'تسليم أعمال', en: 'Work handover' },
      expected_minutes: 20,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'اكتب المعلّق والمهم', en: 'Write down what is pending and important' },
          expected_minutes: 15,
          media_icon: 'handover',
          form: [
            { id: 'notes', type: 'text', label: { ar: 'ملاحظات التسليم', en: 'Handover notes' } },
          ],
        },
        {
          title: { ar: 'توقيع المستلم', en: 'Receiver signature' },
          expected_minutes: 5,
          media_icon: 'handover',
          form: [{ id: 'sign', type: 'signature', label: { ar: 'المستلم', en: 'Receiver' } }],
        },
      ],
    },
  ],
  software: [
    {
      name: { ar: 'تنفيذ', en: 'Build' },
      expected_minutes: 240,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'نفّذ المهمة', en: 'Do the work' },
          expected_minutes: 220,
          media_icon: 'tool',
          form: [
            {
              id: 'ref',
              type: 'text',
              label: { ar: 'رقم المهمة أو الفرع', en: 'Ticket or branch' },
            },
          ],
        },
        {
          title: { ar: 'شغّل الاختبارات', en: 'Run the tests' },
          expected_minutes: 20,
          media_icon: 'checklist',
          form: [
            {
              id: 'tests',
              type: 'select',
              label: { ar: 'النتيجة', en: 'Result' },
              options: [check('pass', 'ناجحة', 'Passing'), check('fail', 'فيها فشل', 'Failing')],
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'مراجعة', en: 'Review' },
      expected_minutes: 60,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'راجع التغيير', en: 'Review the change' },
          expected_minutes: 50,
          media_icon: 'checklist',
          form: [
            {
              id: 'checks',
              type: 'checklist',
              label: { ar: 'تحقق من', en: 'Check' },
              items: [
                check('works', 'يعمل كما طُلب', 'Works as asked'),
                check('tests', 'له اختبارات', 'Has tests'),
                check('safe', 'لا أسرار ولا ثغرات', 'No secrets or holes'),
              ],
            },
          ],
        },
        {
          title: { ar: 'القرار', en: 'Decision' },
          expected_minutes: 10,
          media_icon: 'checklist',
          form: [
            {
              id: 'decision',
              type: 'select',
              label: { ar: 'القرار', en: 'Decision' },
              options: [
                check('approve', 'معتمد', 'Approved'),
                check('changes', 'يحتاج تعديل', 'Needs changes'),
              ],
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'نشر', en: 'Release' },
      expected_minutes: 30,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'انشر التحديث', en: 'Release the update' },
          expected_minutes: 20,
          media_icon: 'truck',
          form: [{ id: 'version', type: 'text', label: { ar: 'رقم الإصدار', en: 'Version' } }],
        },
        {
          title: { ar: 'تأكد أن الخدمة تعمل', en: 'Check the service works' },
          expected_minutes: 10,
          media_icon: 'checklist',
          needs_photo: true,
          photo_hint: { ar: 'لقطة من لوحة المراقبة', en: 'A screenshot of the monitoring page' },
        },
      ],
    },
    {
      name: { ar: 'بلاغ عطل', en: 'Incident report' },
      expected_minutes: 60,
      steps: [
        {
          title: { ar: 'صف العطل وأثره', en: 'Describe the fault and its impact' },
          expected_minutes: 10,
          media_icon: 'tool',
          needs_photo: true,
          photo_hint: { ar: 'لقطة للخطأ', en: 'A screenshot of the error' },
          form: [
            {
              id: 'severity',
              type: 'select',
              label: { ar: 'الأثر', en: 'Impact' },
              options: [
                check('low', 'محدود', 'Limited'),
                check('high', 'يوقف العملاء', 'Stops customers'),
              ],
            },
          ],
        },
        {
          title: { ar: 'أصلح وأكّد', en: 'Fix and confirm' },
          expected_minutes: 50,
          media_icon: 'tool',
          form: [{ id: 'cause', type: 'text', label: { ar: 'السبب', en: 'Cause' } }],
        },
      ],
    },
  ],
  logistics: [
    {
      name: { ar: 'استلام الشحنات', en: 'Receive shipments' },
      expected_minutes: 45,
      size_unit: { ar: 'طرد', en: 'parcel' },
      default_size: 50,
      steps: [
        {
          title: { ar: 'طابق العدد مع البوليصة', en: 'Match the count to the waybill' },
          expected_minutes: 30,
          media_icon: 'box',
          form: [
            { id: 'received', type: 'number', label: { ar: 'المستلم', en: 'Received' }, min: 0 },
            {
              id: 'damaged',
              type: 'number',
              label: { ar: 'التالف', en: 'Damaged' },
              min: 0,
              max: 0,
            },
          ],
        },
        {
          title: { ar: 'صوّر الشحنة', en: 'Photograph the shipment' },
          expected_minutes: 15,
          media_icon: 'box',
          needs_photo: true,
        },
      ],
    },
    {
      name: { ar: 'فرز حسب المسار', en: 'Sort by route' },
      expected_minutes: 60,
      size_unit: { ar: 'طرد', en: 'parcel' },
      default_size: 50,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'افرز الطرود على المسارات', en: 'Sort the parcels onto routes' },
          expected_minutes: 50,
          media_icon: 'box',
          form: [
            {
              id: 'scan',
              type: 'qr',
              label: { ar: 'امسح رمز الرف', en: 'Scan the shelf code' },
              required: false,
            },
          ],
        },
        {
          title: { ar: 'تأكد من الطرود المعلّقة', en: 'Check the parcels on hold' },
          expected_minutes: 10,
          media_icon: 'checklist',
          form: [{ id: 'on_hold', type: 'number', label: { ar: 'معلّق', en: 'On hold' }, min: 0 }],
        },
      ],
    },
    {
      name: { ar: 'تحميل المركبات', en: 'Load the vehicles' },
      expected_minutes: 40,
      requirements: [
        { kind: 'site_check', label: { ar: 'المركبة مفحوصة', en: 'Vehicle checked' } },
      ],
      steps: [
        {
          title: { ar: 'حمّل حسب ترتيب التوصيل', en: 'Load in delivery order' },
          expected_minutes: 35,
          media_icon: 'truck',
          needs_photo: true,
          photo_hint: { ar: 'صوّر الحمولة من الخلف', en: 'Photograph the load from the back' },
        },
        {
          title: { ar: 'أغلق وسجّل العداد', en: 'Close up and note the odometer' },
          expected_minutes: 5,
          media_icon: 'truck',
          form: [
            {
              id: 'odo',
              type: 'number',
              label: { ar: 'العداد', en: 'Odometer' },
              unit: 'km',
              min: 0,
            },
          ],
        },
      ],
    },
    {
      name: { ar: 'توصيل بإثبات تسليم', en: 'Delivery with proof' },
      expected_minutes: 240,
      steps: [
        {
          title: { ar: 'سلّم للعميل', en: 'Hand over to the customer' },
          expected_minutes: 230,
          media_icon: 'handover',
          needs_photo: true,
          photo_hint: { ar: 'الطرد عند الباب', en: 'The parcel at the door' },
          form: [
            {
              id: 'where',
              type: 'location',
              label: { ar: 'موقع التسليم', en: 'Delivery location' },
            },
            {
              id: 'sign',
              type: 'signature',
              label: { ar: 'توقيع المستلم', en: 'Recipient signature' },
            },
          ],
        },
        {
          title: { ar: 'سجّل غير المسلّم وسببه', en: 'Record undelivered parcels and why' },
          expected_minutes: 10,
          media_icon: 'checklist',
          form: [
            {
              id: 'returned',
              type: 'number',
              label: { ar: 'غير المسلّم', en: 'Undelivered' },
              min: 0,
            },
          ],
        },
      ],
    },
  ],
  stations: [
    {
      name: { ar: 'افتتاح المحطة', en: 'Station opening' },
      expected_minutes: 30,
      requirements: [
        { kind: 'site_check', label: { ar: 'المحطة خالية وآمنة', en: 'Station clear and safe' } },
      ],
      steps: [
        {
          title: { ar: 'جولة الافتتاح', en: 'Opening round' },
          expected_minutes: 20,
          media_icon: 'checklist',
          form: [
            {
              id: 'open',
              type: 'checklist',
              label: { ar: 'تحقق من', en: 'Check' },
              items: [
                check('gates', 'البوابات تعمل', 'Gates working'),
                check('screens', 'شاشات المواعيد تعمل', 'Timetable screens on'),
                check('exits', 'مخارج الطوارئ سالكة', 'Emergency exits clear'),
              ],
            },
          ],
        },
        {
          title: { ar: 'صوّر الرصيف جاهزاً', en: 'Photograph the ready platform' },
          expected_minutes: 10,
          media_icon: 'checklist',
          needs_photo: true,
        },
      ],
    },
    {
      name: { ar: 'جولة نقاط العمل', en: 'Work-point round' },
      expected_minutes: 45,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'امسح رمز كل نقطة', en: 'Scan each point code' },
          expected_minutes: 40,
          media_icon: 'checklist',
          form: [{ id: 'point', type: 'qr', label: { ar: 'رمز النقطة', en: 'Point code' } }],
        },
        {
          title: { ar: 'سجّل الملاحظات', en: 'Note any issues' },
          expected_minutes: 5,
          media_icon: 'checklist',
          form: [
            { id: 'issues', type: 'text', label: { ar: 'ملاحظات', en: 'Notes' }, required: false },
          ],
        },
      ],
    },
    {
      name: { ar: 'تسليم الشفت', en: 'Shift handover' },
      expected_minutes: 15,
      needs_final_photo: false,
      steps: [
        {
          title: { ar: 'اكتب المعلّق والمشاكل', en: 'Write down open items and problems' },
          expected_minutes: 10,
          media_icon: 'handover',
          form: [{ id: 'open', type: 'text', label: { ar: 'المعلّق', en: 'Open items' } }],
        },
        {
          title: { ar: 'تأكيد المستلم', en: 'Receiver confirmation' },
          expected_minutes: 5,
          media_icon: 'handover',
          form: [{ id: 'sign', type: 'signature', label: { ar: 'استلمت', en: 'Received' } }],
        },
      ],
    },
    {
      name: { ar: 'بلاغ عطل', en: 'Fault report' },
      expected_minutes: 20,
      steps: [
        {
          title: { ar: 'صوّر العطل وحدد مكانه', en: 'Photograph the fault and mark where' },
          expected_minutes: 10,
          media_icon: 'tool',
          needs_photo: true,
          form: [{ id: 'where', type: 'location', label: { ar: 'المكان', en: 'Location' } }],
        },
        {
          title: { ar: 'أمّن المكان', en: 'Make the area safe' },
          expected_minutes: 10,
          media_icon: 'tool',
          form: [
            {
              id: 'safe',
              type: 'checklist',
              label: { ar: 'تم', en: 'Done' },
              items: [
                check('sign', 'وُضعت علامة', 'Sign placed'),
                check('told', 'أُبلغ المشرف', 'Supervisor told'),
              ],
            },
          ],
        },
      ],
    },
  ],
};

export const PACK_CHAINS: Partial<Record<PackId, PackChain>> = {
  logistics: {
    name: { ar: 'من الاستلام إلى التوصيل', en: 'From receiving to delivery' },
    stages: [0, 1, 2, 3],
  },
  software: {
    name: { ar: 'تنفيذ ← مراجعة ← نشر', en: 'Build → review → release' },
    stages: [0, 1, 2],
  },
};
