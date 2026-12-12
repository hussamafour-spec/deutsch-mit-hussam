-- مثال لإضافة معلّم وطالبة. نفّذيه في SQL Editor بعد إنشاء المستخدمين من:
-- Dashboard → Authentication → Users → Add user (فعّلي Auto Confirm User). انسخي الـ UID لكل مستخدم.
-- الأسماء الحقيقية تدخل هنا في قاعدة البيانات فقط، وليس في ملفات المشروع العلنية.
insert into public.profiles (id, role, name) values ('<TEACHER_UID>', 'teacher', 'حسام');
insert into public.profiles (id, role, name, child_name, origin, origin_ar, gender, teacher_id, settings)
values ('<STUDENT_UID>', 'student', '<الاسم>', '<اسم الابن>', 'Ägypten', 'مصر', 'f', '<TEACHER_UID>',
        '{"threshold": 0.75, "overrides": {}, "note": ""}');
