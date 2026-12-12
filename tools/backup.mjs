// تصدير كل الجداول إلى ملف JSON عبر REST بمفتاح service. الاستخدام:
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node tools/backup.mjs backup.json
import fs from 'node:fs';
const { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: key } = process.env;
if (!url || !key) { console.error('SUPABASE_URL و SUPABASE_SERVICE_KEY مطلوبان'); process.exit(1); }
const out = process.argv[2] || 'backup.json', dump = { at: new Date().toISOString() };
for (const t of ['profiles', 'progress', 'events', 'submissions', 'ai_usage']) {
  const rows = []; let from = 0;
  for (;;) {
    const r = await fetch(`${url}/rest/v1/${t}?select=*`, { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${from}-${from + 999}` } });
    if (!r.ok) { console.error(t, r.status, await r.text()); process.exit(1); }
    const page = await r.json(); rows.push(...page);
    if (page.length < 1000) break; from += 1000;
  }
  dump[t] = rows; console.log(t, rows.length);
}
fs.writeFileSync(out, JSON.stringify(dump));
