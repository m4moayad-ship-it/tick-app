import { describe, expect, it } from 'vitest';
import { PACK_CHAINS, PACK_TEMPLATES } from './packs';
import { PACK_WORKER_TEXT, withWorkerLocales } from './packs-i18n';

/** كل نص {ar, en} داخل الحزم */
function texts(o: unknown, out: Array<Record<string, string>> = []) {
  if (Array.isArray(o)) o.forEach((x) => texts(x, out));
  else if (o && typeof o === 'object') {
    const r = o as Record<string, unknown>;
    if (typeof r.ar === 'string' && typeof r.en === 'string') out.push(r as Record<string, string>);
    else Object.values(r).forEach((x) => texts(x, out));
  }
  return out;
}

describe('sector packs in worker languages', () => {
  it('every pack text has ur, bn and id', () => {
    const missing = texts([PACK_TEMPLATES, PACK_CHAINS])
      .map((t) => t.en!)
      .filter((en) => !PACK_WORKER_TEXT[en]?.every((x) => x.trim().length > 0));
    expect(missing).toEqual([]);
  });

  it('adds the three languages at any depth and keeps ar/en', () => {
    const out = withWorkerLocales({
      name: { ar: 'بلاغ عطل', en: 'Fault report' },
      steps: [
        { form: [{ id: 'where', type: 'location', label: { ar: 'المكان', en: 'Location' } }] },
      ],
    });
    expect(out.name).toEqual({
      ar: 'بلاغ عطل',
      en: 'Fault report',
      ur: 'خرابی کی رپورٹ',
      bn: 'ত্রুটির রিপোর্ট',
      id: 'Laporan kerusakan',
    });
    expect(out.steps[0]!.form[0]!.id).toBe('where');
    expect((out.steps[0]!.form[0]!.label as Record<string, string>).id).toBe('Lokasi');
  });

  it('translated pack chains keep their stage order', () => {
    for (const def of Object.values(PACK_CHAINS)) {
      const t = withWorkerLocales(def!);
      expect(t.stages).toEqual(def!.stages);
      expect(texts(t)[0]).toHaveProperty('bn');
    }
  });
});
