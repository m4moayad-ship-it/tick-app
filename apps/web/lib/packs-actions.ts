'use server';

import { PACK_CHAINS, PACK_TEMPLATES, type PackId } from '@/lib/packs';
import { withWorkerLocales } from '@/lib/packs-i18n';
import { supabaseServer } from '@/lib/supabase/server';

export type InstallResult =
  | { ok: true; installed: number; skipped: number; chain: { ar: string; en: string } | null }
  | { ok: false; error: 'not_allowed' | 'failed'; installed: number };

/**
 * تثبيت حزمة قطاع: بجلسة الشخص نفسه (RLS + template.manage)، عبر دوال القوالب نفسها،
 * فيُنشأ كل قالب مسودة ثم يُنشر. القالب الموجود بنفس الاسم يُتخطى (التثبيت مرة ثانية آمن).
 */
export async function installPack(pack: PackId): Promise<InstallResult> {
  // نصوص الحزمة بالخمس لغات: العامل يرى القالب بلغته
  const templates = PACK_TEMPLATES[pack]?.map(withWorkerLocales);
  if (!templates) return { ok: false, error: 'failed', installed: 0 };
  const db = await supabaseServer();
  const { data: can } = await db.rpc('i_can', { perm: 'template.manage' });
  if (!can) return { ok: false, error: 'not_allowed', installed: 0 };

  const { data: existing } = await db.from('templates').select('id, name').eq('active', true);
  // اسم القالب بالعربي ← معرّفه (للموجود والمثبّت الآن)، لربط سلسلة الحزمة
  const byName = new Map(
    (existing ?? []).map((x) => [(x.name as { ar?: string }).ar ?? '', x.id as string]),
  );
  let installed = 0;
  let skipped = 0;
  for (const tpl of templates) {
    if (byName.has(tpl.name.ar)) {
      skipped++;
      continue;
    }
    const { data: tplId, error: e1 } = await db.rpc('tpl_create', { p_name: tpl.name });
    if (e1 || !tplId) return { ok: false, error: 'failed', installed };
    const { data: ver } = await db
      .from('template_versions')
      .select('id, company_id')
      .eq('template_id', tplId)
      .eq('status', 'draft')
      .single();
    if (!ver) return { ok: false, error: 'failed', installed };
    const { error: e2 } = await db
      .from('template_versions')
      .update({
        expected_minutes: tpl.expected_minutes,
        ...(tpl.size_unit ? { size_unit: tpl.size_unit } : {}),
        default_size: tpl.default_size ?? 1,
        needs_final_photo: tpl.needs_final_photo ?? true,
      })
      .eq('id', ver.id);
    const { error: e3 } = await db.from('template_steps').insert(
      tpl.steps.map((s, i) => ({
        company_id: ver.company_id,
        version_id: ver.id,
        position: i,
        title: s.title,
        instructions: s.instructions ?? null,
        needs_photo: s.needs_photo ?? false,
        photo_hint: s.photo_hint ?? null,
        expected_minutes: s.expected_minutes,
        media_icon: s.media_icon ?? null,
        form: (s.form ?? []) as never,
      })),
    );
    const { error: e4 } = tpl.requirements?.length
      ? await db.from('template_requirements').insert(
          tpl.requirements.map((r, i) => ({
            company_id: ver.company_id,
            version_id: ver.id,
            kind: r.kind,
            label: r.label,
            position: i,
          })),
        )
      : { error: null };
    if (e2 || e3 || e4) return { ok: false, error: 'failed', installed };
    const { error: e5 } = await db.rpc('tpl_publish', { p_version: ver.id });
    if (e5) return { ok: false, error: 'failed', installed };
    byName.set(tpl.name.ar, tplId as string);
    installed++;
  }

  // سلسلة الحزمة اليومية: مرة واحدة، إن لم توجد سلسلة بنفس الاسم
  const def = withWorkerLocales(PACK_CHAINS[pack]);
  let chain: { ar: string; en: string } | null = null;
  if (def) {
    const stageIds = def.stages.map((i) => byName.get(templates[i]!.name.ar));
    const { data: same } = await db
      .from('chains')
      .select('id')
      .eq('active', true)
      .eq('name->>ar', def.name.ar);
    if (stageIds.every(Boolean) && (same ?? []).length === 0) {
      const { error } = await db.rpc('chain_save', {
        p_chain: null,
        p_name: def.name,
        p_site: null,
        p_templates: stageIds as string[],
      } as never);
      if (!error) chain = def.name;
    }
  }
  return { ok: true, installed, skipped, chain };
}
