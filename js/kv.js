// تخزين مفتاح/قيمة آمن: يرجع لذاكرة مؤقتة إن كان localStorage ممنوعاً (بعض الإطارات المعزولة)
const mem = {};
export const kv = {
  get(k) { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete mem[k]; } },
};
