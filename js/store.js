// طبقة التخزين: واجهة واحدة بمحرّكين.
//  - local: داخل المتصفح (للتجربة والاختبار فقط، لا ينتقل بين الأجهزة)
//  - cloud: Supabase (حسابات، قاعدة بيانات مع RLS، تخزين صور، دالة ذكاء اصطناعي)
// باقي التطبيق لا يعرف أيهما يعمل.
import { CONFIG } from './config.js';
import { kv } from './kv.js';

const rid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const nowIso = () => new Date().toISOString();

/* ---------- ضغط الصور قبل الرفع ---------- */
export async function compressImage(file, max = 1400, quality = 0.72) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  return await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
}
const blobToDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });

/* ============================ محلي ============================ */
function makeLocal() {
  const KEY = 'dmh.local.v1', SES = 'dmh.local.session';
  const read = () => { try { return JSON.parse(kv.get(KEY)); } catch { return null; } };
  const write = (db) => kv.set(KEY, JSON.stringify(db));
  const db = () => {
    let d = read();
    if (!d) {
      d = {
        profiles: [
          { id: 'teacher-demo', role: 'teacher', name: 'الأستاذ (تجريبي)', settings: {} },
          { id: 'student-demo', role: 'student', name: 'Salma', child_name: 'Adam', origin: 'Ägypten', gender: 'f', teacher_id: 'teacher-demo', settings: { threshold: 0.75, overrides: {}, note: '' }, created_at: nowIso(), ...(CONFIG.DEMO_STUDENT || {}) },
        ],
        states: {}, events: [], subs: [], ai: {},
      };
      write(d);
    }
    return d;
  };
  const mut = (fn) => { const d = db(); const r = fn(d); write(d); return r; };
  const prof = (id) => db().profiles.find((p) => p.id === id) || null;

  return {
    mode: 'local',
    async init() { const id = kv.get(SES); return id ? prof(id) : null; },
    async login() { throw new Error('الدخول بالإيميل متاح في النسخة الأونلاين فقط.'); },
    async loginDemo(role) { const p = db().profiles.find((x) => x.role === role); kv.set(SES, p.id); return p; },
    async logout() { kv.del(SES); },
    async getProfile(id) { return prof(id); },
    async listStudents() { return db().profiles.filter((p) => p.role === 'student'); },
    async updateProfile(id, patch) { return mut((d) => { const p = d.profiles.find((x) => x.id === id); Object.assign(p, patch); return p; }); },
    async updateSettings(id, patch) { return mut((d) => { const p = d.profiles.find((x) => x.id === id); p.settings = { ...(p.settings || {}), ...patch }; return p; }); },
    async loadState(id) { const s = db().states[id]; return s ? { state: s.state, updated_at: s.updated_at } : null; },
    async saveState(id, state) { mut((d) => { d.states[id] = { state, updated_at: nowIso() }; }); },
    async listProgress() { const d = db(); const o = {}; for (const [k, v] of Object.entries(d.states)) o[k] = v; return o; },
    async logEvent(studentId, type, payload = {}) { mut((d) => { d.events.push({ id: rid(), student_id: studentId, type, payload, created_at: nowIso() }); if (d.events.length > 3000) d.events.splice(0, d.events.length - 3000); }); },
    async listEvents(studentId, limit = 200) { return db().events.filter((e) => e.student_id === studentId).slice(-limit).reverse(); },
    async createSubmission(sub) { return mut((d) => { const r = { id: rid(), status: 'new', created_at: nowIso(), ...sub }; d.subs.push(r); return r; }); },
    async listSubmissions({ studentId, status } = {}) { return db().subs.filter((s) => (!studentId || s.student_id === studentId) && (!status || s.status === status)).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async updateSubmission(id, patch) { return mut((d) => { const s = d.subs.find((x) => x.id === id); Object.assign(s, patch); return s; }); },
    async uploadImage(studentId, blob) { return await blobToDataUrl(blob); },
    async uploadFile(studentId, blob) { return await blobToDataUrl(blob); },
    async imageUrl(path) { return path; },
    async ai() { const e = new Error('الذكاء الاصطناعي غير مفعّل في النسخة التجريبية.'); e.code = 'no_ai'; throw e; },
  };
}

/* ============================ سحابي (Supabase) ============================ */
function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.supabase) return res();
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('تعذّر تحميل مكتبة الاتصال'));
    document.head.appendChild(s);
  });
}

async function makeCloud() {
  await loadScript(new URL('./vendor/supabase.js', import.meta.url).href);
  const sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  const ok = ({ data, error }) => { if (error) throw new Error(error.message || String(error)); return data; };

  const getProfile = async (id) => ok(await sb.from('profiles').select('*').eq('id', id).maybeSingle());

  return {
    mode: 'cloud',
    async init() {
      const { data } = await sb.auth.getSession();
      const u = data?.session?.user;
      return u ? await getProfile(u.id) : null;
    },
    async login(email, password) {
      const d = ok(await sb.auth.signInWithPassword({ email, password }));
      const p = await getProfile(d.user.id);
      if (!p) throw new Error('الحساب موجود لكن ما له ملف. راجعي الأستاذ.');
      return p;
    },
    async loginDemo() { throw new Error('الدخول التجريبي غير متاح في النسخة الأونلاين.'); },
    async logout() { await sb.auth.signOut(); },
    getProfile,
    async listStudents() { return ok(await sb.from('profiles').select('*').eq('role', 'student').order('name')); },
    async updateProfile(id, patch) { return ok(await sb.from('profiles').update(patch).eq('id', id).select().single()); },
    async updateSettings(id, patch) {
      const cur = await getProfile(id);
      return ok(await sb.from('profiles').update({ settings: { ...(cur?.settings || {}), ...patch } }).eq('id', id).select().single());
    },
    async loadState(id) {
      const r = ok(await sb.from('progress').select('state,updated_at').eq('student_id', id).maybeSingle());
      return r ? { state: r.state, updated_at: r.updated_at } : null;
    },
    async saveState(id, state) { ok(await sb.from('progress').upsert({ student_id: id, state, updated_at: nowIso() })); },
    async listProgress() {
      const rows = ok(await sb.from('progress').select('student_id,state,updated_at'));
      const o = {}; for (const r of rows) o[r.student_id] = { state: r.state, updated_at: r.updated_at }; return o;
    },
    async logEvent(studentId, type, payload = {}) { ok(await sb.from('events').insert({ student_id: studentId, type, payload })); },
    async listEvents(studentId, limit = 200) { return ok(await sb.from('events').select('*').eq('student_id', studentId).order('created_at', { ascending: false }).limit(limit)); },
    async createSubmission(sub) { return ok(await sb.from('submissions').insert(sub).select().single()); },
    async listSubmissions({ studentId, status } = {}) {
      let q = sb.from('submissions').select('*').order('created_at', { ascending: false });
      if (studentId) q = q.eq('student_id', studentId);
      if (status) q = q.eq('status', status);
      return ok(await q);
    },
    async updateSubmission(id, patch) { return ok(await sb.from('submissions').update(patch).eq('id', id).select().single()); },
    async uploadImage(studentId, blob) { return this.uploadFile(studentId, blob, 'jpg', 'image/jpeg'); },
    async uploadFile(studentId, blob, ext = 'bin', contentType = 'application/octet-stream') {
      const path = `${studentId}/${Date.now()}-${rid().slice(0, 8)}.${ext}`;
      ok(await sb.storage.from('homework').upload(path, blob, { contentType }));
      return path;
    },
    async imageUrl(path) {
      if (!path) return null;
      const r = ok(await sb.storage.from('homework').createSignedUrl(path, 3600));
      return r.signedUrl;
    },
    async ai(kind, payload) {
      const { data, error } = await sb.functions.invoke('ai', { body: { kind, ...payload } });
      if (error) {
        let msg = error.message || 'خطأ';
        try { const j = await error.context?.json?.(); if (j?.error) { msg = j.error; const e = new Error(msg); e.code = j.code; throw e; } } catch (e) { if (e.code) throw e; }
        throw new Error(msg);
      }
      if (data?.error) { const e = new Error(data.error); e.code = data.code; throw e; }
      return data;
    },
  };
}

export async function createStore() {
  return CONFIG.SUPABASE_URL ? await makeCloud() : makeLocal();
}
