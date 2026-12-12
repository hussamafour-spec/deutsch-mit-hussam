// أدوات عرض صغيرة مشتركة
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const de = (s) => `<span class="de" dir="ltr" lang="de">${esc(s)}</span>`;
export const nl2br = (s) => esc(s).replace(/\n/g, '<br>');
export const pct = (x) => `${Math.round((x || 0) * 100)}%`;

export function ago(iso, now = Date.now()) {
  if (!iso) return 'لسه ما بدأتش';
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 90) return 'دلوقتي';
  if (s < 3600) return `من ${Math.round(s / 60)} دقيقة`;
  if (s < 86400) return `من ${Math.round(s / 3600)} ساعة`;
  const d = Math.round(s / 86400);
  return d === 1 ? 'من يوم' : `من ${d} يوم`;
}
export function dateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
export const stars = (n, max = 5) => Array.from({ length: max }, (_, i) => `<span class="${i < n ? 'on' : ''}">★</span>`).join('');

const P = {
  home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/>',
  path: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  cards: '<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 3h12a2 2 0 012 2v11"/>',
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-3 0-6 1-9z"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  speaker: '<path d="M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 7M18 14.5a6.5 6.5 0 013.5 5.5"/>',
  out: '<path d="M10 4H5v16h5M16 8l4 4-4 4M20 12H9"/>',
  back: '<path d="M9 5l7 7-7 7"/>',
  img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
export const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

/* نطق الألماني بمحرّك الجهاز (اختياري، يختفي إن لم يتوفر صوت ألماني) */
export function ttsOK() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const v = speechSynthesis.getVoices();
  return v.length === 0 || v.some((x) => (x.lang || '').toLowerCase().startsWith('de'));
}
export function speak(text) {
  if (!ttsOK()) return false;
  const u = new SpeechSynthesisUtterance(String(text).replace(/\|/g, ' '));
  u.lang = 'de-DE'; u.rate = 0.85;
  const v = speechSynthesis.getVoices().find((x) => (x.lang || '').toLowerCase().startsWith('de'));
  if (v) u.voice = v;
  speechSynthesis.cancel(); speechSynthesis.speak(u);
  return true;
}
export const speakBtn = (text, cls = '') => (ttsOK() ? `<button class="spk ${cls}" data-act="speak" data-say="${esc(text)}" aria-label="استمعي">${ic('speaker')}</button>` : '');

export function toast(msg, kind = '') {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.className = `toast ${kind} on`; t.textContent = msg;
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 3200);
}

export const SPECIAL = ['ä', 'ö', 'ü', 'ß', 'Ä', 'Ö', 'Ü'];
export const specialBar = (target) => `<div class="special" aria-label="حروف خاصة">${SPECIAL.map((c) => `<button type="button" data-act="ins" data-ch="${c}" data-target="${target}">${c}</button>`).join('')}</div>`;
export function insertAtCursor(el, ch) {
  const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, s) + ch + el.value.slice(e);
  el.selectionStart = el.selectionEnd = s + ch.length;
  el.focus();
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/* ---- عرض التسليمات (مشترك بين الطالبة والمعلم) ---- */
export function aiFbHtml(fb) {
  if (!fb) return '';
  const ms = (fb.mistakes || []).map((m) => `<li>${de(m.wrong)} ← ${de(m.right)}<small>${esc(m.why_ar || '')}</small></li>`).join('');
  return `<div class="aifb"><b>${ic('spark')} تصحيح آلي مبدئي</b>${fb.corrected ? `<p>${de(fb.corrected)}</p>` : ''}${ms ? `<ul>${ms}</ul>` : fb.corrected ? '<p class="muted">مفيش أخطاء واضحة.</p>' : ''}${fb.praise_ar ? `<p>${esc(fb.praise_ar)}</p>` : ''}${fb.level_note_ar ? `<p class="muted">${esc(fb.level_note_ar)}</p>` : ''}${fb.raw ? `<p>${esc(fb.raw)}</p>` : ''}</div>`;
}
export function mediaHtml(x, url) {
  return x.kind === 'voice' ? `<audio class="vplay" controls preload="none" src="${esc(url)}"></audio>` : `<a href="${esc(url)}" target="_blank" rel="noopener"><img class="thumb" src="${esc(url)}" alt="صورة الواجب"></a>`;
}
export function subHtml(x, imgUrl, who) {
  const rev = x.status === 'reviewed';
  return `<article class="card pad sub ${rev ? 'reviewed' : ''}" data-id="${x.id}">
    <div class="row between"><small class="muted">${dateTime(x.created_at)}</small><span class="pill ${rev ? 'ok' : ''}">${rev ? 'اتصحّحت' : 'مستنية الأستاذ'}</span></div>
    ${x.prompt ? `<p class="muted small prompt">${nl2br(x.prompt)}</p>` : ''}
    <p class="subtext">${nl2br(x.body || '')}</p>
    ${imgUrl ? mediaHtml(x, imgUrl) : ''}
    ${aiFbHtml(x.ai_feedback)}
    ${rev ? `<div class="tfb"><b>تصحيح الأستاذ</b> <span class="stars">${stars(x.teacher_score || 0)}</span><p>${nl2br(x.teacher_feedback || '')}</p></div>` : ''}
  </article>`;
}
