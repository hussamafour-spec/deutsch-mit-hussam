// السياق المشترك بين الشاشات
import * as E from './engine.js';
import { CONFIG } from './config.js';

export const A = {
  store: null,
  user: null,          // الحساب الداخل
  curriculum: null,
  bank: [],            // بنك مهام كتابة الامتحان
  raw: {},             // محتوى الوحدات الخام (بقوالب)
  state: null,         // حالة الطالبة (لحساب الطالبة فقط)
  run: null,           // جلسة تمرين جارية
  rev: null,           // جلسة مراجعة جارية
  sync: 'ok',
};
export const actions = {};

export const settingsOf = (p) => p?.settings || {};
export const varsOf = (p) => E.varsFor(p || A.user);
export function unitFor(id, profile) {
  const raw = A.raw[id];
  return raw ? E.deepFill(raw, varsOf(profile)) : null;
}
export const unitIds = () => E.flatUnits(A.curriculum).map((u) => u.id);

export const app = () => document.getElementById('app');
export function render(html) { app().innerHTML = html; }
let memHash = '#/';
export const curHash = () => (CONFIG.MEMORY_ROUTE ? memHash : (location.hash || '#/'));
export function nav(hash) {
  if (CONFIG.MEMORY_ROUTE) { memHash = hash; window.dispatchEvent(new HashChangeEvent('hashchange')); return; }
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash;
}

export const STEP_AR = { learn: 'تعلّمي', practice: 'تمرّني', test: 'اختبري نفسك' };
export const STATUS_AR = { locked: 'مقفلة', open: 'جاهزة', learned: 'اتعلمتها', practiced: 'اتمرنت', passed: 'ناجحة' };
export const EVENT_AR = {
  session_start: 'فتحت المنصة', unit_learned: 'خلّصت تعلّم وحدة', practice_done: 'أنهت تمرين', test_result: 'نتيجة اختبار',
  review_done: 'جلسة مراجعة كلمات', writing_submitted: 'أرسلت كتابة', answers: 'إجابات تمرين', ask_ai: 'سألت المساعد', mock_result: 'محاكاة امتحان', paper_submitted: 'سلّمت ورقة الوحدة', voice_submitted: 'أرسلت تسجيل صوتي',
};
