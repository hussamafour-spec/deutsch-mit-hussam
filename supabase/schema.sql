-- ألماني مع الأستاذ حسام: مخطط قاعدة البيانات (Supabase / Postgres)
-- التشغيل: Supabase Dashboard → SQL Editor → الصقي الملف كله → Run.
-- المبادئ:
--   1) لا حذف أبداً: لا توجد سياسة DELETE لأي جدول، فلا يضيع شيء.
--   2) الطالبة ترى وتكتب بياناتها فقط. المعلم يقرأ بيانات طلابه ويكتب التصحيح والإعدادات فقط.
--   3) سجل الأحداث (events) للإضافة فقط.

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        text not null check (role in ('student','teacher')),
  name        text not null,
  child_name  text,
  origin      text default 'Ägypten',
  origin_ar   text default 'مصر',
  gender      text not null default 'f' check (gender in ('f','m')),
  teacher_id  uuid references public.profiles(id),
  settings    jsonb not null default '{}'::jsonb,   -- threshold, overrides, note (يكتبها المعلم فقط)
  created_at  timestamptz not null default now()
);

create table if not exists public.progress (
  student_id  uuid primary key references public.profiles(id) on delete cascade,
  state       jsonb not null,
  updated_at  timestamptz not null default now()
);

create table if not exists public.events (
  id          bigint generated always as identity primary key,
  student_id  uuid not null references public.profiles(id) on delete cascade,
  type        text not null,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists events_student_time on public.events (student_id, created_at desc);

create table if not exists public.submissions (
  id               uuid primary key default gen_random_uuid(),
  student_id       uuid not null references public.profiles(id) on delete cascade,
  kind             text not null default 'writing' check (kind in ('writing','homework','voice')),
  unit_id          text,
  prompt           text,
  body             text,
  image_path       text,
  ai_feedback      jsonb,
  teacher_feedback text,
  teacher_score    int check (teacher_score between 1 and 5),
  status           text not null default 'new' check (status in ('new','reviewed')),
  created_at       timestamptz not null default now(),
  reviewed_at      timestamptz
);
create index if not exists submissions_student_time on public.submissions (student_id, created_at desc);
create index if not exists submissions_status on public.submissions (status);

create table if not exists public.ai_usage (
  student_id  uuid not null references public.profiles(id) on delete cascade,
  day         date not null,
  count       int not null default 0,
  primary key (student_id, day)
);

-- ---------- دوال مساعدة (security definer حتى لا تدخل في حلقة سياسات) ----------
create or replace function public.is_teacher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'teacher');
$$;

create or replace function public.teaches(student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_teacher()
     and exists (select 1 from public.profiles s where s.id = student and s.teacher_id = auth.uid());
$$;

-- يمنع تغيير الدور أو المعلم أو المعرّف من أي مستخدم عادي (فقط من لوحة Supabase / service role)
create or replace function public.guard_profile_update() returns trigger
language plpgsql as $$
begin
  if (new.role is distinct from old.role or new.teacher_id is distinct from old.teacher_id or new.id is distinct from old.id)
     and coalesce(auth.role(), 'service_role') not in ('service_role', 'supabase_admin') and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'role/teacher_id are read-only';
  end if;
  return new;
end $$;
drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update before update on public.profiles
  for each row execute function public.guard_profile_update();

-- يمنع الطالبة من تعديل نص كتابتها بعد الإرسال أو كتابة التصحيح (التحديث للمعلم فقط أصلاً، وهذا حزام ثانٍ)
create or replace function public.guard_submission_update() returns trigger
language plpgsql as $$
begin
  if new.student_id is distinct from old.student_id or new.body is distinct from old.body
     or new.image_path is distinct from old.image_path or new.created_at is distinct from old.created_at then
    raise exception 'submission content is immutable';
  end if;
  if new.status = 'reviewed' and old.status <> 'reviewed' then new.reviewed_at := now(); end if;
  return new;
end $$;
drop trigger if exists guard_submission_update on public.submissions;
create trigger guard_submission_update before update on public.submissions
  for each row execute function public.guard_submission_update();

-- ---------- RLS ----------
alter table public.profiles    enable row level security;
alter table public.progress    enable row level security;
alter table public.events      enable row level security;
alter table public.submissions enable row level security;
alter table public.ai_usage    enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.teaches(id));
drop policy if exists profiles_teacher_update on public.profiles;
create policy profiles_teacher_update on public.profiles for update to authenticated
  using (public.teaches(id)) with check (public.teaches(id));

drop policy if exists progress_select on public.progress;
create policy progress_select on public.progress for select to authenticated
  using (student_id = auth.uid() or public.teaches(student_id));
drop policy if exists progress_insert on public.progress;
create policy progress_insert on public.progress for insert to authenticated
  with check (student_id = auth.uid());
drop policy if exists progress_update on public.progress;
create policy progress_update on public.progress for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());

drop policy if exists events_select on public.events;
create policy events_select on public.events for select to authenticated
  using (student_id = auth.uid() or public.teaches(student_id));
drop policy if exists events_insert on public.events;
create policy events_insert on public.events for insert to authenticated
  with check (student_id = auth.uid());

drop policy if exists subs_select on public.submissions;
create policy subs_select on public.submissions for select to authenticated
  using (student_id = auth.uid() or public.teaches(student_id));
drop policy if exists subs_insert on public.submissions;
create policy subs_insert on public.submissions for insert to authenticated
  with check (student_id = auth.uid() and status = 'new' and teacher_feedback is null and teacher_score is null and ai_feedback is null);
drop policy if exists subs_teacher_update on public.submissions;
create policy subs_teacher_update on public.submissions for update to authenticated
  using (public.teaches(student_id)) with check (public.teaches(student_id));

drop policy if exists ai_usage_select on public.ai_usage;
create policy ai_usage_select on public.ai_usage for select to authenticated
  using (student_id = auth.uid() or public.teaches(student_id));
-- الكتابة في ai_usage وai_feedback تتم من دالة ai فقط بمفتاح service role (يتجاوز RLS)

-- ---------- صلاحيات الجداول (لا DELETE لأحد) ----------
revoke all on public.profiles, public.progress, public.events, public.submissions, public.ai_usage from anon, authenticated;
grant select on public.profiles, public.ai_usage to authenticated;
grant update on public.profiles to authenticated;
grant select, insert, update on public.progress to authenticated;
grant select, insert on public.events to authenticated;
grant select, insert, update on public.submissions to authenticated;

-- ---------- تخزين صور الواجبات (خاص) ----------
insert into storage.buckets (id, name, public) values ('homework', 'homework', false) on conflict (id) do nothing;

drop policy if exists homework_insert on storage.objects;
create policy homework_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'homework' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists homework_select on storage.objects;
create policy homework_select on storage.objects for select to authenticated
  using (bucket_id = 'homework' and ((storage.foldername(name))[1] = auth.uid()::text or public.teaches(((storage.foldername(name))[1])::uuid)));

-- ---------- عدّاد الذكاء الاصطناعي اليومي (ذرّي، تستدعيه الدالة ai فقط) ----------
-- يرجع العدد الجديد، أو NULL إذا بلغ الحد (فلا تتم الزيادة)
create or replace function public.bump_ai_usage(p_student uuid, p_limit int)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.ai_usage (student_id, day, count) values (p_student, current_date, 1)
  on conflict (student_id, day) do update set count = public.ai_usage.count + 1
    where public.ai_usage.count < p_limit
  returning count into n;
  return n;
end $$;
revoke all on function public.bump_ai_usage(uuid, int) from public, anon, authenticated;
grant execute on function public.bump_ai_usage(uuid, int) to service_role;

-- ---------- دالة تنشيط يومية (يستدعيها GitHub Actions لمنع إيقاف المشروع المجاني) ----------
create or replace function public.keepalive() returns int language sql stable as $$ select 1 $$;
grant execute on function public.keepalive() to anon, authenticated;
