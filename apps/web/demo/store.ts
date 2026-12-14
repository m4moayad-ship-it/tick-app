'use client';

import {
  evaluateReadiness,
  scaleQuantity,
  roundQty,
  type MaterialRequirement,
  type ReadinessResult,
  type Requirement,
} from '@tick/domain';
import { useSyncExternalStore } from 'react';
import { createCatering } from './catering';
import { withDefaults } from './defaults';
import { createFieldOps } from './field-ops';
import { createGeneral } from './general';
import type {
  Company,
  CompanySettings,
  EscalationStep,
  Item,
  LocalizedText,
  Message,
  ModuleKey,
  Person,
  Schedule,
  Site,
  Task,
  Template,
  TermKey,
} from './types';

/**
 * مخزن العرض التفاعلي (المرحلة 2 فقط). كل إجراء هنا يقابل دالة خادم في المراحل 3–10،
 * والشاشات تستدعيه بنفس الأسماء، فالاستبدال لاحقاً لا يمس الواجهة.
 */
export type Pack = Company['pack'];

export interface DemoState {
  version: number;
  pack: Pack;
  companies: Record<Pack, Company>;
  viewer: Record<Pack, string>;
}

const STORAGE_KEY = 'tick:demo:v3';
const VERSION = 3;

function fresh(): DemoState {
  return {
    version: VERSION,
    pack: 'catering',
    companies: {
      catering: withDefaults(createCatering()),
      field_ops: withDefaults(createFieldOps()),
      general: withDefaults(createGeneral()),
    },
    viewer: { catering: 'p-rafiq', field_ops: 'f-super', general: 'g-irfan' },
  };
}

let state: DemoState | null = null;
const listeners = new Set<() => void>();

function load(): DemoState {
  if (state) return state;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === VERSION) return (state = parsed);
    }
  } catch {
    // التخزين غير متاح: نبدأ من جديد
  }
  return (state = fresh());
}

function commit(next: DemoState) {
  state = next;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // يبقى في الذاكرة فقط
  }
  listeners.forEach((l) => l());
}

/** يعدّل نسخة من الشركة النشطة ويحفظها. */
function mutate(fn: (co: Company, s: DemoState) => void) {
  const next = structuredClone(load());
  fn(next.companies[next.pack], next);
  commit(next);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

const SERVER_SNAPSHOT = fresh();
export function useDemo<T>(selector: (s: DemoState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(load()),
    () => selector(SERVER_SNAPSHOT),
  );
}

export function useCompany(): Company {
  return useDemo((s) => s.companies[s.pack]);
}

export function useViewer(): Person {
  return useDemo((s) => {
    const co = s.companies[s.pack];
    return co.people.find((p) => p.id === s.viewer[s.pack]) ?? co.people[0]!;
  });
}

/* ───────────── المحددات (تُستخدم في الواجهة والاختبارات) ───────────── */

const RESERVING: Task['status'][] = ['ready', 'in_progress', 'pending_approval'];

export function templateOf(co: Company, task: Task) {
  const tpl = co.templates.find((t) => t.id === task.templateId);
  if (!tpl) throw new Error(`Template ${task.templateId} not found`);
  return tpl;
}

export function personOf(co: Company, id: string): Person | undefined {
  return co.people.find((p) => p.id === id);
}

export function itemOf(co: Company, id: string): Item {
  const item = co.items.find((i) => i.id === id);
  if (!item) throw new Error(`Item ${id} not found`);
  return item;
}

function readinessWarehouses(co: Company): Set<string> {
  return new Set(co.warehouses.filter((w) => w.feedsReadiness).map((w) => w.id));
}

/** الموجود في مخازن الجاهزية بدون المنتهي (البرومبت §8). */
export function onHand(
  co: Company,
  itemId: string,
  now: Date,
  warehouses = readinessWarehouses(co),
): number {
  return roundQty(
    itemOf(co, itemId)
      .batches.filter((b) => warehouses.has(b.warehouseId))
      .filter((b) => !b.expiresAt || new Date(b.expiresAt) > now)
      .reduce((sum, b) => sum + b.qty, 0),
  );
}

/** المحجوز لمهام أخرى جاهزة أو جارية. */
export function reservedByOthers(co: Company, itemId: string, taskId: string): number {
  return roundQty(
    co.tasks
      .filter((t) => t.id !== taskId && RESERVING.includes(t.status))
      .reduce((sum, t) => {
        const m = templateOf(co, t).materials.find((x) => x.itemId === itemId);
        return sum + (m ? scaleQuantity(m.perUnit, t.size) : 0);
      }, 0),
  );
}

/** يبني متطلبات المهمة لحظياً من القالب والمخزون والمعدات ووثائق المسؤول. */
export function requirementsOf(co: Company, task: Task, now: Date): Requirement[] {
  const tpl = templateOf(co, task);
  const materials: MaterialRequirement[] = tpl.materials.map((m) => ({
    id: `mat-${m.itemId}`,
    kind: 'material',
    itemId: m.itemId,
    required: scaleQuantity(m.perUnit, task.size),
    available: Math.max(
      0,
      roundQty(onHand(co, m.itemId, now) - reservedByOthers(co, m.itemId, task.id)),
    ),
    unit: itemOf(co, m.itemId).unit,
  }));
  const assignee = personOf(co, task.assigneeId);
  const extra = task.extraRequirements.map((r): Requirement => {
    if (r.kind === 'asset') {
      const asset = co.assets.find((a) => a.id === r.assetId);
      return asset
        ? { ...r, condition: asset.condition, calibrationDueAt: asset.calibrationDueAt }
        : r;
    }
    if (r.kind === 'person_qualification') {
      return { ...r, expiresAt: assignee?.documents[0]?.expiresAt ?? null };
    }
    if (r.kind === 'predecessor') {
      const pre = co.tasks.find((t) => t.id === r.taskId);
      return { ...r, completed: pre?.status === 'completed' };
    }
    return r;
  });
  return [...materials, ...extra];
}

export function readinessOf(co: Company, task: Task, now: Date): ReadinessResult {
  return evaluateReadiness(requirementsOf(co, task, now), now);
}

/* ───────────── الإجراءات ───────────── */

const iso = () => new Date().toISOString();
let seq = 0;
const uid = (p: string) => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function systemMessage(co: Company, task: Task, kind: Message['system'], body: LocalizedText) {
  co.messages.push({
    id: uid('m'),
    conversationId: task.conversationId,
    authorId: 'system',
    at: iso(),
    status: 'delivered',
    system: kind,
    body,
  });
}

/** يعيد تقييم مهمة بعد أي تغيير يخصها (البرومبت §8: إعادة فحص تلقائية). */
function recheck(co: Company, taskId: string) {
  const task = co.tasks.find((t) => t.id === taskId);
  if (!task || !['new', 'checking', 'blocked', 'ready'].includes(task.status)) return;
  if (task.override && task.status === 'ready') return;
  const now = new Date();
  const result = readinessOf(co, task, now);
  const before = task.status;
  task.status =
    result.outcome === 'ready' ? 'ready' : result.outcome === 'blocked' ? 'blocked' : 'checking';

  for (const item of result.items) {
    if (item.requirement.kind !== 'material' || item.state !== 'missing') continue;
    const itemId = item.requirement.itemId;
    const open = co.shortages.find(
      (s) => s.taskId === task.id && s.itemId === itemId && s.status !== 'resolved',
    );
    if (!open) {
      co.shortages.push({
        id: uid('sh'),
        taskId: task.id,
        itemId,
        qty: item.shortage ?? 0,
        status: 'open',
        createdAt: iso(),
        notifiedAt: iso(),
      });
    }
  }
  if (before !== 'ready' && task.status === 'ready') {
    systemMessage(co, task, 'ready', {
      ar: 'المهمة جاهزة، تقدر تبدأ الآن',
      en: 'The task is ready, you can start now',
    });
  }
}

function recheckAll(co: Company) {
  co.tasks.forEach((t) => recheck(co, t.id));
}

export const demo = {
  setPack(pack: Pack) {
    const next = structuredClone(load());
    next.pack = pack;
    commit(next);
  },
  setViewer(personId: string) {
    const next = structuredClone(load());
    next.viewer[next.pack] = personId;
    commit(next);
  },
  /** إعادة ضبط العرض. */
  reset() {
    commit(fresh());
  },

  openTask(taskId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (task?.status === 'new') {
        task.status = 'checking';
        recheck(co, taskId);
      }
    });
  },

  /** صرف من دفعة محددة (الأقرب انتهاءً مقترحة) إلى مخزن الجاهزية. */
  issueShortage(shortageId: string, batchId: string) {
    mutate((co) => {
      const sh = co.shortages.find((s) => s.id === shortageId);
      if (!sh) return;
      const item = itemOf(co, sh.itemId);
      const source = item.batches.find((b) => b.id === batchId);
      const target = co.warehouses.find((w) => w.feedsReadiness);
      if (!source || !target) return;
      const qty = Math.min(source.qty, sh.qty);
      source.qty = roundQty(source.qty - qty);
      const dest = item.batches.find(
        (b) => b.warehouseId === target.id && b.expiresAt === source.expiresAt,
      );
      if (dest) dest.qty = roundQty(dest.qty + qty);
      else
        item.batches.push({ ...source, id: uid('b'), warehouseId: target.id, qty, location: 'IN' });
      sh.status = 'resolved';
      const task = co.tasks.find((t) => t.id === sh.taskId);
      if (task) {
        systemMessage(co, task, 'issued', {
          ar: `تم صرف ${qty} ${item.unit === 'kg' ? 'كغ' : item.unit} من ${item.name.ar}`,
          en: `Issued ${qty} ${item.unit} of ${item.name.en}`,
        });
      }
      recheckAll(co);
    });
  },

  markOrdered(shortageId: string) {
    mutate((co) => {
      const sh = co.shortages.find((s) => s.id === shortageId);
      if (sh) sh.status = 'ordered';
    });
  },

  submitConditionPhoto(taskId: string, requirementId: string) {
    mutate((co) => {
      const req = co.tasks
        .find((t) => t.id === taskId)
        ?.extraRequirements.find((r) => r.id === requirementId);
      if (req?.kind === 'condition_photo') req.photo = 'verified';
      recheck(co, taskId);
    });
  },

  confirmSiteCheck(taskId: string, requirementId: string) {
    mutate((co) => {
      const req = co.tasks
        .find((t) => t.id === taskId)
        ?.extraRequirements.find((r) => r.id === requirementId);
      if (req?.kind === 'site_check') req.confirmed = true;
      recheck(co, taskId);
    });
  },

  reassign(taskId: string, personId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (task) task.assigneeId = personId;
      recheck(co, taskId);
    });
  },

  swapAsset(taskId: string, requirementId: string, assetId: string) {
    mutate((co) => {
      const req = co.tasks
        .find((t) => t.id === taskId)
        ?.extraRequirements.find((r) => r.id === requirementId);
      if (req?.kind === 'asset') req.assetId = assetId;
      recheck(co, taskId);
    });
  },

  override(taskId: string, reason: string, note: string, byId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (!task || task.status !== 'blocked') return;
      task.status = 'ready';
      task.override = { by: byId, reason, note, at: iso() };
      systemMessage(co, task, 'override', {
        ar: 'تجاوز المشرف النقص (مسجّل)',
        en: 'Supervisor override recorded',
      });
    });
  },

  startTask(taskId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (!task || task.status !== 'ready') return;
      task.status = 'in_progress';
      task.startedAt = iso();
      systemMessage(co, task, 'started', { ar: 'بدأ التنفيذ', en: 'Work started' });
    });
  },

  completeStep(
    taskId: string,
    index: number,
    opts: { photo?: boolean; values?: Record<string, string | number>; offline?: boolean },
  ) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      const step = task?.steps[index];
      if (!task || !step) return;
      step.done = true;
      step.doneAt = iso();
      step.photo = opts.photo;
      step.values = opts.values;
      step.pendingSync = opts.offline;
      task.pendingSync = opts.offline || undefined;
      task.currentStep = Math.min(index + 1, task.steps.length - 1);
    });
  },

  submitForApproval(taskId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (!task || task.status !== 'in_progress') return;
      task.status = 'pending_approval';
      task.submittedAt = iso();
      task.finalPhoto = true;
    });
  },

  /** الاعتماد: مكتملة + خصم المخزون بالأقرب انتهاءً (FEFO). */
  approve(taskId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (!task || task.status !== 'pending_approval') return;
      task.status = 'completed';
      task.completedAt = iso();
      const wh = readinessWarehouses(co);
      for (const m of templateOf(co, task).materials) {
        let remaining = scaleQuantity(m.perUnit, task.size);
        const batches = itemOf(co, m.itemId)
          .batches.filter((b) => wh.has(b.warehouseId) && b.qty > 0)
          .sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999'));
        for (const b of batches) {
          const take = Math.min(b.qty, remaining);
          b.qty = roundQty(b.qty - take);
          remaining = roundQty(remaining - take);
          if (remaining <= 0) break;
        }
      }
      systemMessage(co, task, 'approved', { ar: 'تم الاعتماد', en: 'Approved' });
      recheckAll(co);
    });
  },

  reject(taskId: string, step: number, reason: string, note: string, byId: string) {
    mutate((co) => {
      const task = co.tasks.find((t) => t.id === taskId);
      if (!task || task.status !== 'pending_approval') return;
      task.status = 'in_progress';
      task.rejection = { by: byId, reason, note, at: iso(), step };
      task.steps.forEach((s, i) => {
        if (i >= step) s.done = false;
      });
      task.currentStep = step;
    });
  },

  sendMessage(conversationId: string, body: string, authorId: string, photo?: boolean) {
    mutate((co) => {
      co.messages.push({
        id: uid('m'),
        conversationId,
        authorId,
        body,
        at: iso(),
        status: 'sent',
        photo,
      });
    });
  },

  markRead(conversationId: string) {
    mutate((co) => {
      const c = co.conversations.find((x) => x.id === conversationId);
      if (c) c.unread = 0;
    });
  },

  checkIn(personId: string, distanceM: number) {
    mutate((co) => {
      const p = personOf(co, personId);
      if (!p) return;
      p.checkedInAt = iso();
      p.onShift = true;
      co.attendance.push({
        personId,
        date: iso(),
        checkIn: iso(),
        lateMinutes: 0,
        distanceM,
        flags: [],
      });
    });
  },

  checkOut(personId: string) {
    mutate((co) => {
      const rec = [...co.attendance].reverse().find((a) => a.personId === personId && !a.checkOut);
      if (rec) rec.checkOut = iso();
      const p = personOf(co, personId);
      if (p) p.checkedInAt = undefined;
    });
  },

  setAssetCondition(assetId: string, condition: 'ok' | 'broken', reason?: LocalizedText) {
    mutate((co) => {
      const a = co.assets.find((x) => x.id === assetId);
      if (!a) return;
      a.condition = condition;
      a.brokenReason = condition === 'broken' ? reason : undefined;
      recheckAll(co);
    });
  },

  /* ───── إجراءات لوحة التحكم ───── */

  setModule(key: ModuleKey, on: boolean) {
    mutate((co) => {
      co.settings.modules[key] = on;
    });
  },

  setTerm(key: TermKey, text: LocalizedText | null) {
    mutate((co) => {
      if (text) co.settings.terms[key] = text;
      else delete co.settings.terms[key];
    });
  },

  toggleSchedule(id: string) {
    mutate((co) => {
      const s = co.schedules.find((x) => x.id === id);
      if (s) s.paused = !s.paused;
    });
  },

  saveSchedule(schedule: Schedule) {
    mutate((co) => {
      const i = co.schedules.findIndex((x) => x.id === schedule.id);
      if (i >= 0) co.schedules[i] = schedule;
      else co.schedules.push(schedule);
    });
  },

  /** حفظ مسودة القالب (الخطوات والمواد) بدون تغيير الإصدار المنشور. */
  saveTemplateDraft(template: Template) {
    mutate((co) => {
      const i = co.templates.findIndex((x) => x.id === template.id);
      if (i >= 0) co.templates[i] = { ...template, status: 'draft' };
    });
  },

  /** النشر ينشئ إصداراً جديداً؛ المهام الجارية تبقى على إصدارها (البرومبت §3). */
  publishTemplate(templateId: string, note: LocalizedText, byId: string) {
    mutate((co) => {
      const tpl = co.templates.find((x) => x.id === templateId);
      if (!tpl) return;
      tpl.version += 1;
      tpl.status = 'published';
      tpl.updatedAt = iso();
      tpl.versions.unshift({ version: tpl.version, publishedAt: iso(), by: byId, note });
      co.audit.unshift({
        id: uid('a'),
        at: iso(),
        actorId: byId,
        action: { ar: 'نشر إصدار قالب', en: 'Published template version' },
        entity: { ar: `${tpl.name.ar} v${tpl.version}`, en: `${tpl.name.en} v${tpl.version}` },
      });
    });
  },

  updateSite(siteId: string, patch: Partial<Pick<Site, 'geofence'>>) {
    mutate((co) => {
      const s = co.sites.find((x) => x.id === siteId);
      if (s) Object.assign(s, patch);
    });
  },

  setEscalation(steps: EscalationStep[], precheckAt: string) {
    mutate((co) => {
      co.escalation = steps;
      co.precheckAt = precheckAt;
    });
  },

  /** تسجيل تالف: خصم من الأقرب انتهاءً + سجل تدقيق، ثم إعادة فحص المهام. */
  recordDamage(itemId: string, qty: number, reason: string) {
    mutate((co, s) => {
      const item = itemOf(co, itemId);
      let remaining = qty;
      for (const b of [...item.batches].sort((a, c) =>
        (a.expiresAt ?? '9999').localeCompare(c.expiresAt ?? '9999'),
      )) {
        const take = Math.min(b.qty, remaining);
        b.qty = roundQty(b.qty - take);
        remaining = roundQty(remaining - take);
        if (remaining <= 0) break;
      }
      co.audit.unshift({
        id: uid('a'),
        at: iso(),
        actorId: s.viewer[s.pack],
        action: { ar: `تسجيل تالف (${reason})`, en: `Recorded damage (${reason})` },
        entity: item.name,
        diff: [{ field: { ar: 'الكمية', en: 'Quantity' }, from: '', to: `-${qty} ${item.unit}` }],
      });
      recheckAll(co);
    });
  },

  addCustomField(
    label: LocalizedText,
    entity: CompanySettings['customFields'][number]['entity'],
    type: CompanySettings['customFields'][number]['type'],
  ) {
    mutate((co) => {
      co.settings.customFields.push({
        id: uid('cf'),
        entity,
        label,
        type,
        reportable: type !== 'text',
      });
    });
  },

  markSetup(step: CompanySettings['setupDone'][number]) {
    mutate((co) => {
      if (!co.settings.setupDone.includes(step)) co.settings.setupDone.push(step);
    });
  },
};

// للاختبارات الآلية في التطوير فقط (لقطات الشاشات تختار الدور بهذا). لا يوجد في الإنتاج.
if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production') {
  (window as unknown as { __tick: typeof demo }).__tick = demo;
}
