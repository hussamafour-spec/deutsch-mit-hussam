// الواجب الورقي: يتولّد من حقل `paper` داخل الوحدة، ويُطبع من المتصفح (A4).
// بدون أي اعتماد على DOM، فيمكن اختباره في Node.

export const PAPER_TYPES = ['trace', 'copy', 'complete', 'free', 'dictation', 'read'];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nl2br = (s) => esc(s).replace(/\n/g, '<br>');

export function sectionsOf(unit) { return unit?.paper?.sections || []; }
export function dictationWords(unit) { return sectionsOf(unit).filter((s) => s.type === 'dictation').flatMap((s) => s.words || []); }
export function readSentences(unit) { return sectionsOf(unit).filter((s) => s.type === 'read').flatMap((s) => s.sentences || []); }
export function hasRead(unit) { return readSentences(unit).length > 0; }

// أخطاء بنية الورقة (لاختبارات المحتوى)
export function validatePaper(p) {
  const errs = [];
  if (!p || typeof p !== 'object') return ['paper is not an object'];
  if (!p.title_ar) errs.push('title_ar');
  if (!Array.isArray(p.sections) || !p.sections.length) return [...errs, 'sections'];
  p.sections.forEach((s, i) => {
    const at = `sections[${i}]`;
    if (!PAPER_TYPES.includes(s.type)) return errs.push(`${at}.type`);
    if (!s.title_ar) errs.push(`${at}.title_ar`);
    const list = { trace: 'lines', complete: 'lines', copy: 'words', dictation: 'words', read: 'sentences' }[s.type];
    if (list && !(Array.isArray(s[list]) && s[list].length && s[list].every((x) => typeof x === 'string' && x.trim()))) errs.push(`${at}.${list}`);
    if (s.type === 'free' && !s.prompt_ar) errs.push(`${at}.prompt_ar`);
  });
  return errs;
}

// نص يوصل للأستاذ مع صورة الورقة: عنوان الوحدة + كلمات الإملاء (هو بس اللي بيعرفها)
export function paperPrompt(unit) {
  const dw = dictationWords(unit);
  return `ورقة الوحدة · ${unit.title_ar}` + (dw.length ? `\nإملاء: ${dw.join(' · ')}` : '');
}

const De = (s) => `<span class="de" dir="ltr">${esc(s)}</span>`;
const trace = (s) => `<div class="pp-trace" dir="ltr">${esc(s)}</div>`;
const free = (n = 1) => '<div class="pp-free"></div>'.repeat(Math.max(1, n));

function section(s, n) {
  const head = `<h3 class="pp-h"><span class="pp-n">${n}</span>${esc(s.title_ar)}</h3>${s.hint_ar ? `<p class="pp-hint">${esc(s.hint_ar)}</p>` : ''}`;
  let body = '';
  if (s.type === 'trace') body = s.lines.map((l) => trace(l) + free(s.free ?? 1)).join('');
  else if (s.type === 'copy') body = s.words.map((w) => `<div class="pp-blk"><div class="pp-lbl" dir="ltr">${esc(w)}</div>${trace(`${w}  ${w}`)}${free(1)}</div>`).join('');
  else if (s.type === 'complete') body = s.lines.map((l, i) => `<div class="pp-blk"><div class="pp-lbl">${i + 1}.</div>${trace(l)}${free(1)}</div>`).join('');
  else if (s.type === 'free') body = `<div class="pp-box">${nl2br(s.prompt_ar)}</div>${free(s.lines ?? 4)}`;
  else if (s.type === 'dictation') body = s.words.map((_, i) => `<div class="pp-dic"><b>${i + 1}</b><i></i></div>`).join('');
  else if (s.type === 'read') body = `<ul class="pp-read">${s.sentences.map((x) => `<li><span class="pp-sq"></span>${De(x)}</li>`).join('')}</ul>`;
  return `<section class="pp-sec">${head}${body}</section>`;
}

export function paperHtml(unit, { name = '', date = '' } = {}) {
  const p = unit.paper;
  const secs = p.sections.map((s, i) => section(s, i + 1)).join('');
  return `<article class="pp">
    <header class="pp-top"><div><h1>${esc(p.title_ar)}</h1><div class="pp-sub">${esc(unit.title_ar)} · ${De(unit.title_de)}</div></div>
      <div class="pp-who">${esc(name)}<small>${esc(date)}</small></div></header>
    ${p.intro_ar ? `<div class="pp-box">${nl2br(p.intro_ar)}</div>` : ''}
    ${secs}
    ${p.check_ar?.length ? `<div class="pp-box ok"><b>راجعي نفسك قبل ما تصوّري:</b><ul>${p.check_ar.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
    <footer class="pp-foot">صوّري الورقة وارفعيها في صفحة الوحدة على المنصة</footer>
  </article>`;
}
