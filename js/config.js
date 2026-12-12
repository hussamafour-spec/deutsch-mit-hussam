// الإعدادات العامة. المفتاح anon مصمم ليكون علنياً، والحماية الفعلية في قواعد RLS داخل Supabase.
// اتركي SUPABASE_URL فارغاً لتشغيل النسخة التجريبية المحلية (بيانات داخل المتصفح فقط).
export const CONFIG = {
  SUPABASE_URL: 'https://juzpkpiootxbsfnstnle.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_Knn7nhCmH5xCqtlEOjfd2w_9yUr-eqd',
  AI_ENABLED: false,          // يُفعَّل بعد نشر دالة ai وإضافة مفتاح Anthropic في Supabase
  AI_DAILY_LIMIT: 20,         // الحد اليومي لكل طالبة (يُفرض أيضاً داخل الدالة)
  APP_TITLE: 'ألماني مع الأستاذ حسام',
  MEMORY_ROUTE: false,         // true داخل إطار لا يسمح بـ #/path (مثل الأرتيفاكت): التنقل في الذاكرة
  DEMO_STUDENT: null,          // بيانات الطالبة التجريبية في الوضع المحلي (اختياري)
  APP_SHORT: 'ألماني مع حسام',
};
