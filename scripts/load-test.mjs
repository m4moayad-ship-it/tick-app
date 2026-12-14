#!/usr/bin/env node
/**
 * اختبار حمل بسيط بلا مكتبات (المرحلة 12 — بديل k6 المذكور في الخطة): طلبات متزامنة لمدة محددة،
 * ويطبع عدد الطلبات بالثانية وزمن الاستجابة (الوسيط، 95%، 99%) ونسبة الأخطاء لكل مسار.
 *   node scripts/load-test.mjs http://localhost:3100 --c 50 --s 15 /ar /api/health
 * لا تشغّله على الرابط العام: الباقات المجانية لها حدود، والغرض قياس التطبيق نفسه محلياً.
 */
const args = process.argv.slice(2);
const base = args.find((a) => /^https?:\/\//.test(a)) ?? 'http://localhost:3100';
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? Number(args[i + 1]) : d;
};
const concurrency = opt('--c', 50);
const seconds = opt('--s', 15);
const paths = args.filter((a) => a.startsWith('/'));
if (!paths.length) paths.push('/ar', '/api/health');
if (!/localhost|127\.0\.0\.1/.test(base) && !args.includes('--i-know')) {
  console.error('للتشغيل المحلي فقط (أضف --i-know إن كنت تقصد غير ذلك).');
  process.exit(1);
}

const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))] ?? 0;

for (const path of paths) {
  const url = base + path;
  const times = [];
  let errors = 0;
  const end = Date.now() + seconds * 1000;
  const worker = async () => {
    while (Date.now() < end) {
      const t0 = performance.now();
      try {
        const res = await fetch(url, { redirect: 'manual' });
        await res.arrayBuffer();
        if (res.status >= 500) errors++;
      } catch {
        errors++;
      }
      times.push(performance.now() - t0);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  times.sort((a, b) => a - b);
  const n = times.length;
  console.log(
    `${path.padEnd(14)} ${String(Math.round(n / seconds)).padStart(5)} req/s  ` +
      `p50 ${pct(times, 50).toFixed(0)}ms  p95 ${pct(times, 95).toFixed(0)}ms  p99 ${pct(times, 99).toFixed(0)}ms  ` +
      `errors ${((errors / Math.max(1, n)) * 100).toFixed(2)}%  (${n} requests, ${concurrency} concurrent)`,
  );
}
