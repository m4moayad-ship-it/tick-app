import type { Locale } from '@tick/i18n';
import type { Requirement, TaskStatus } from '@tick/domain';

/**
 * نموذج بيانات العرض. يطابق أسماء الجداول المخططة في ARCHITECTURE،
 * وفي المراحل اللاحقة يُستبدل مصدره بـ Supabase بدون تغيير الواجهات.
 */
export type LocalizedText = { ar: string; en: string } & Partial<Record<Locale, string>>;

export function lt(text: LocalizedText, locale: Locale): string {
  return text[locale] ?? (locale === 'ar' ? text.ar : text.en);
}

export type Role =
  'owner' | 'branch_manager' | 'supervisor' | 'worker' | 'warehouse_keeper' | 'auditor';

export interface Person {
  id: string;
  name: LocalizedText;
  role: Role;
  /** لغة واجهة الموظف وصوت زر "استمع". */
  locale: Locale;
  siteId: string;
  departmentId?: string;
  title: LocalizedText;
  documents: Array<{ id: string; type: LocalizedText; expiresAt: string | null }>;
  onShift: boolean;
  checkedInAt?: string;
}

export type SiteKind = 'kitchen' | 'camp' | 'station' | 'depot' | 'office';

export interface Site {
  id: string;
  name: LocalizedText;
  kind: SiteKind;
  /** المواقع المؤقتة: تاريخ تفعيل وانتهاء. */
  activeFrom?: string;
  activeTo?: string;
  geofence: { lat: number; lng: number; radiusM: number };
}

export type ItemCategory =
  | 'grains'
  | 'meat'
  | 'produce'
  | 'spices'
  | 'oils'
  | 'dairy'
  | 'bakery'
  | 'drinks'
  | 'packaging'
  | 'hygiene'
  | 'parts'
  | 'consumables';

export interface Batch {
  id: string;
  warehouseId: string;
  qty: number;
  expiresAt: string | null;
  location: string;
}

export interface Item {
  id: string;
  name: LocalizedText;
  category: ItemCategory;
  unit: UnitCode;
  minQty: number;
  batches: Batch[];
}

export type UnitCode = 'kg' | 'g' | 'l' | 'pcs' | 'box' | 'can' | 'tray' | 'set';

export interface Asset {
  id: string;
  name: LocalizedText;
  kind: 'pot' | 'burner' | 'oven' | 'fridge' | 'vehicle' | 'probe' | 'tool' | 'ppe' | 'platform';
  siteId: string;
  condition: 'ok' | 'broken' | 'in_use';
  brokenReason?: LocalizedText;
  calibrationDueAt?: string;
  lastCleanAt?: string;
  code: string;
}

export type FormFieldDef =
  | { id: string; type: 'number'; label: LocalizedText; unit: string; min?: number; max?: number }
  | { id: string; type: 'checklist'; label: LocalizedText; items: LocalizedText[] }
  | { id: string; type: 'signature'; label: LocalizedText }
  | { id: string; type: 'count'; label: LocalizedText; unit: string };

export interface StepDef {
  id: string;
  title: LocalizedText;
  instructions: LocalizedText;
  /** تلميح الصورة يظهر في الكاميرا. */
  photoHint?: LocalizedText;
  needsPhoto: boolean;
  expectedMinutes: number;
  media:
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
  form?: FormFieldDef[];
}

export interface Template {
  id: string;
  name: LocalizedText;
  version: number;
  status: 'published' | 'draft';
  sizeUnit: LocalizedText;
  defaultSize: number;
  steps: StepDef[];
  /** الكمية لكل وحدة حجم. */
  materials: Array<{ itemId: string; perUnit: number }>;
  assets: string[];
  needsCleanPhoto: boolean;
  qualifications: LocalizedText[];
  departmentId: string;
  updatedAt: string;
  versions: Array<{ version: number; publishedAt: string; by: string; note: LocalizedText }>;
}

export type Priority = 'normal' | 'high' | 'urgent';

export interface StepProgress {
  done: boolean;
  doneAt?: string;
  photo?: boolean;
  values?: Record<string, string | number>;
  pendingSync?: boolean;
}

export interface Task {
  id: string;
  code: string;
  templateId: string;
  templateVersion: number;
  title: LocalizedText;
  siteId: string;
  departmentId: string;
  dueAt: string;
  startedAt?: string;
  submittedAt?: string;
  completedAt?: string;
  size: number;
  assigneeId: string;
  status: TaskStatus;
  priority: Priority;
  /** المتطلبات غير المادية (المواد تُحسب من المخزون لحظياً). */
  extraRequirements: Requirement[];
  steps: StepProgress[];
  currentStep: number;
  conversationId: string;
  pendingSync?: boolean;
  override?: { by: string; reason: string; note: string; at: string };
  rejection?: { by: string; reason: string; note: string; at: string; step: number };
  finalPhoto?: boolean;
}

export type ShortageStatus = 'open' | 'ordered' | 'resolved';

export interface ShortageRequest {
  id: string;
  taskId: string;
  itemId: string;
  qty: number;
  status: ShortageStatus;
  createdAt: string;
  notifiedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  authorId: string | 'system';
  body: LocalizedText | string;
  at: string;
  photo?: boolean;
  status: 'sending' | 'sent' | 'delivered' | 'read';
  system?: 'blocked' | 'ready' | 'issued' | 'started' | 'approved' | 'override';
}

export interface Conversation {
  id: string;
  kind: 'site' | 'department' | 'task' | 'direct';
  title: LocalizedText;
  taskId?: string;
  memberIds: string[];
  muted?: boolean;
  unread: number;
}

export interface AttendanceRecord {
  personId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  lateMinutes: number;
  distanceM?: number;
  flags: Array<'offline' | 'low_accuracy' | 'mock_location'>;
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string;
  action: LocalizedText;
  entity: LocalizedText;
  diff?: Array<{ field: LocalizedText; from: string; to: string }>;
}

/** بيانات الشركة قبل إضافة الإعدادات الافتراضية (defaults.ts). */
export type BaseCompany = Omit<Company, 'settings' | 'schedules' | 'escalation' | 'precheckAt'>;

/** الوحدات القابلة للإيقاف (المستوى 1). */
export type { ModuleKey } from '@tick/domain';
import type { ModuleKey } from '@tick/domain';
export type TermKey = 'task' | 'warehouse' | 'site';

export interface CompanySettings {
  modules: Record<ModuleKey, boolean>;
  /** مصطلحات مخصصة فوق ملفات الترجمة. */
  terms: Partial<Record<TermKey, LocalizedText>>;
  customFields: Array<{
    id: string;
    entity: 'item' | 'asset' | 'person' | 'task';
    label: LocalizedText;
    type: 'text' | 'number' | 'date' | 'select';
    reportable: boolean;
  }>;
  requirementTypes: Array<{ id: string; label: LocalizedText; kind: string; builtIn: boolean }>;
  setupDone: Array<'site' | 'items' | 'template' | 'team' | 'schedule'>;
}

export type AssignmentMode = 'person' | 'group' | 'shift' | 'rotation';

export interface Schedule {
  id: string;
  templateId: string;
  title: LocalizedText;
  /** أيام الأسبوع: 0 = الأحد. */
  days: number[];
  time: string;
  size: number;
  assignment: AssignmentMode;
  assigneeId?: string;
  paused: boolean;
  exceptions: LocalizedText[];
}

export interface EscalationStep {
  afterMinutes: number;
  notify: Role;
}

export interface Company {
  settings: CompanySettings;
  schedules: Schedule[];
  escalation: EscalationStep[];
  precheckAt: string;
  id: string;
  name: LocalizedText;
  pack: 'catering' | 'field_ops' | 'general';
  sites: Site[];
  departments: Array<{ id: string; name: LocalizedText }>;
  people: Person[];
  items: Item[];
  warehouses: Array<{ id: string; name: LocalizedText; siteId: string; feedsReadiness: boolean }>;
  assets: Asset[];
  templates: Template[];
  tasks: Task[];
  shortages: ShortageRequest[];
  conversations: Conversation[];
  messages: Message[];
  attendance: AttendanceRecord[];
  audit: AuditEntry[];
  /** يوم واحد للخلف، لعرض قراءة حرارة خارج النطاق (PLAN: بيانات العرض). */
  readingsOutOfRange: Array<{ taskTitle: LocalizedText; value: number; unit: string; at: string }>;
}
