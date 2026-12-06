-- ============================================================================
-- SEED DATA: ETS 2022 TEST 1 - DAY 02 (HUY) & VA 4 LOI BUOI 1
-- File SQL idempotent (chay lai nhieu lan khong loi, khong trung bai).
-- Khop chinh xac schema.sql va migrations 001..016.
-- ============================================================================

alter table public.questions add column if not exists audio_script text;
alter table public.error_bank add column if not exists audio_script text;
alter table public.error_bank add column if not exists primary_tag text;
alter table public.error_bank add column if not exists sub_skill text;
alter table public.error_bank add column if not exists tag_source text;
alter table public.error_bank add column if not exists tag_verified boolean not null default false;
alter table public.error_bank add column if not exists verified_at timestamptz;
alter table public.error_bank add column if not exists updated_at timestamptz default now();
alter table public.error_bank add column if not exists last_selected_option text;

do $$
declare
  v_huy_id uuid;
  v_owner_id uuid;
  v_folder_id uuid;
  v_parent_folder_id uuid;
  v_assign_id uuid;
  v_lib_id uuid;
  v_existing_card_id uuid;
  v_ellis_book_id uuid;
  v_affected_sub_ids uuid[] := '{}'::uuid[];
  v_step_sub_ids uuid[] := '{}'::uuid[];
  v_q_ids uuid[] := '{}'::uuid[];
  v_q22_script text := 'W-Br: Who''s doing the product demonstration this afternoon?
M-Au: (A) That bus station is closed, sorry.
(B) I''m leaving for New York at lunchtime.
(C) Let me show you a few more.';
  v_q12_script text := 'M-Cn: How often do I have to submit my time sheet?
W-Br: (A) Five sheets of paper.
(B) You need to do it once a week.
(C) No, I don''t usually wear a watch.';
begin
  -- Tra cuu chinh xac student_id va teacher_id cua hoc sinh Huy
  select id, teacher_id
    into v_huy_id, v_owner_id
  from public.students
  where lower(trim(name)) like '%huy%'
  order by created_at asc
  limit 1;

  if v_huy_id is null or v_owner_id is null then
    raise exception 'Khong tim thay hoc sinh ten Huy trong bang public.students.';
  end if;

  -- ==========================================================================
  -- PHAN 1: VA 4 LOI DU LIEU BUOI 1 (DOI CHIEU ETS 2022 - TEST 1)
  -- ==========================================================================

  -- 1a) Sua 2022-T1-Q7 ("Why was this afternoon''s meeting canceled?") -> correct_option = B
  select coalesce(array_agg(distinct q.id), '{}'::uuid[]) into v_q_ids
  from public.questions q
  join public.assignments a on a.id = q.assignment_id
  where a.teacher_id = v_owner_id
    and q.part = 2
    and (
      q.question_text ilike '%Why was this afternoon''s meeting canceled%'
      or q.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?7([^0-9a-z]|$)|(^|[^a-z0-9])q0?7([^0-9a-z]|$))'
    );
  if coalesce(array_length(v_q_ids, 1), 0) > 0 then
    update public.questions set correct_option = 'B' where id = any(v_q_ids);
    with regraded as (
      update public.submission_answers sa
      set is_correct = (upper(trim(coalesce(sa.selected_option, ''))) = 'B')
      where sa.question_id = any(v_q_ids)
      returning sa.submission_id
    )
    select coalesce(array_agg(distinct submission_id), '{}'::uuid[]) into v_step_sub_ids from regraded;
    v_affected_sub_ids := v_affected_sub_ids || v_step_sub_ids;
  end if;

  delete from public.error_bank eb
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.question_text ilike '%Why was this afternoon''s meeting canceled%'
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?7([^0-9a-z]|$)|(^|[^a-z0-9])q0?7([^0-9a-z]|$))'
    )
    and upper(trim(coalesce(eb.last_selected_option, eb.selected_option, ''))) = 'B';

  update public.error_bank eb
  set correct_option = 'B', updated_at = now()
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.question_text ilike '%Why was this afternoon''s meeting canceled%'
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?7([^0-9a-z]|$)|(^|[^a-z0-9])q0?7([^0-9a-z]|$))'
    );

  -- 1b) Sua 2022-T1-Q17 -> correct_option = C
  select coalesce(array_agg(distinct q.id), '{}'::uuid[]) into v_q_ids
  from public.questions q
  join public.assignments a on a.id = q.assignment_id
  where a.teacher_id = v_owner_id
    and q.part = 2
    and q.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?17([^0-9a-z]|$)|(^|[^a-z0-9])q0?17([^0-9a-z]|$))';
  if coalesce(array_length(v_q_ids, 1), 0) > 0 then
    update public.questions set correct_option = 'C' where id = any(v_q_ids);
    with regraded as (
      update public.submission_answers sa
      set is_correct = (upper(trim(coalesce(sa.selected_option, ''))) = 'C')
      where sa.question_id = any(v_q_ids)
      returning sa.submission_id
    )
    select coalesce(array_agg(distinct submission_id), '{}'::uuid[]) into v_step_sub_ids from regraded;
    v_affected_sub_ids := v_affected_sub_ids || v_step_sub_ids;
  end if;

  delete from public.error_bank eb
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?17([^0-9a-z]|$)|(^|[^a-z0-9])q0?17([^0-9a-z]|$))'
    )
    and upper(trim(coalesce(eb.last_selected_option, eb.selected_option, ''))) = 'C';

  update public.error_bank eb
  set correct_option = 'C', updated_at = now()
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?17([^0-9a-z]|$)|(^|[^a-z0-9])q0?17([^0-9a-z]|$))'
    );

  -- 1c) Sua 2022-T1-Q22 -> correct_option = B + cap nhat audio_script chinh thuc
  select coalesce(array_agg(distinct q.id), '{}'::uuid[]) into v_q_ids
  from public.questions q
  join public.assignments a on a.id = q.assignment_id
  where a.teacher_id = v_owner_id
    and q.part = 2
    and (
      q.question_text ilike '%Who''s doing the product demonstration%'
      or q.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?22([^0-9a-z]|$)|(^|[^a-z0-9])q0?22([^0-9a-z]|$))'
    );
  if coalesce(array_length(v_q_ids, 1), 0) > 0 then
    update public.questions
    set correct_option = 'B', audio_script = v_q22_script
    where id = any(v_q_ids);
    with regraded as (
      update public.submission_answers sa
      set is_correct = (upper(trim(coalesce(sa.selected_option, ''))) = 'B')
      where sa.question_id = any(v_q_ids)
      returning sa.submission_id
    )
    select coalesce(array_agg(distinct submission_id), '{}'::uuid[]) into v_step_sub_ids from regraded;
    v_affected_sub_ids := v_affected_sub_ids || v_step_sub_ids;
  end if;

  delete from public.error_bank eb
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.question_text ilike '%Who''s doing the product demonstration%'
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?22([^0-9a-z]|$)|(^|[^a-z0-9])q0?22([^0-9a-z]|$))'
    )
    and upper(trim(coalesce(eb.last_selected_option, eb.selected_option, ''))) = 'B';

  update public.error_bank eb
  set correct_option = 'B', audio_script = v_q22_script, updated_at = now()
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.question_text ilike '%Who''s doing the product demonstration%'
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?22([^0-9a-z]|$)|(^|[^a-z0-9])q0?22([^0-9a-z]|$))'
    );

  -- 2) Bo sung audio_script chinh thuc cho Q12 ("How often do I have to submit my time sheet?")
  select coalesce(array_agg(distinct q.id), '{}'::uuid[]) into v_q_ids
  from public.questions q
  join public.assignments a on a.id = q.assignment_id
  where a.teacher_id = v_owner_id
    and q.part = 2
    and (
      q.question_text ilike '%How often do I have to submit my time sheet%'
      or q.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?12([^0-9a-z]|$)|(^|[^a-z0-9])q0?12([^0-9a-z]|$))'
    );
  if coalesce(array_length(v_q_ids, 1), 0) > 0 then
    update public.questions
    set correct_option = 'B', audio_script = v_q12_script
    where id = any(v_q_ids);
    with regraded as (
      update public.submission_answers sa
      set is_correct = (upper(trim(coalesce(sa.selected_option, ''))) = 'B')
      where sa.question_id = any(v_q_ids)
      returning sa.submission_id
    )
    select coalesce(array_agg(distinct submission_id), '{}'::uuid[]) into v_step_sub_ids from regraded;
    v_affected_sub_ids := v_affected_sub_ids || v_step_sub_ids;
  end if;

  update public.error_bank eb
  set correct_option = 'B', audio_script = v_q12_script, updated_at = now()
  where eb.student_id = v_huy_id
    and eb.part = 2
    and (
      eb.question_id = any(v_q_ids)
      or eb.question_text ilike '%How often do I have to submit my time sheet%'
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?12([^0-9a-z]|$)|(^|[^a-z0-9])q0?12([^0-9a-z]|$))'
    );

  -- Tinh lai score_correct tren cac submissions bi anh huong
  if coalesce(array_length(v_affected_sub_ids, 1), 0) > 0 then
    update public.submissions sub
    set score_correct = coalesce((
      select count(*)::int
      from public.submission_answers sa
      where sa.submission_id = sub.id and sa.is_correct = true
    ), 0)
    where sub.id = any(v_affected_sub_ids);
  end if;

  -- 3) Sua nhan loi cau Q117 trong error_bank cua Huy (cot error_tags co kieu text[])
  update public.error_bank eb
  set
    primary_tag = 'rc_p56_word_form',
    error_tags = array['rc_p56_word_form']::text[],
    sub_skill = 'Từ loại (Word Form)',
    tag_source = 'teacher',
    tag_verified = true,
    verified_at = now(),
    updated_at = now()
  where eb.student_id = v_huy_id
    and (
      eb.question_text ilike '%To receive%please be sure%'
      or eb.source_label ~* '(2022[^a-z0-9]*t1[^a-z0-9]*q0?117([^0-9a-z]|$)|(^|[^a-z0-9])q0?117([^0-9a-z]|$))'
    );

  -- 4) Mo khoa Ellis Island Chapter 1 va Chapter 2
  for v_ellis_book_id in
    select id from public.reading_books
    where lower(title) like '%ellis island%'
      and (teacher_id is null or teacher_id = v_owner_id)
  loop
    update public.reading_sections
    set is_unlocked = true
    where book_id = v_ellis_book_id
      and lower(trim(title)) in ('chapter 1', 'chapter 2');
  end loop;

  -- ==========================================================================
  -- PHAN 2: NAP 6 TU VUNG DAY 02 VAO vocab_library & vocab_cards CHO HUY
  -- ==========================================================================

  insert into public.vocab_library (
    word, part_of_speech, toeic_meaning, common_trap_meaning, example_sentence, tags
  ) values (
    'sign up',
    'v',
    'đăng ký tham gia (= write one''s name down / register)',
    'biển báo hướng lên trên (nhầm danh từ ''sign'' là biển hiệu)',
    'Would you like to sign up for the company retreat?',
    '["Day 02","ETS 2022 T1"]'::jsonb
  )
  on conflict (word_normalized) do update set
    part_of_speech = excluded.part_of_speech,
    toeic_meaning = excluded.toeic_meaning,
    common_trap_meaning = excluded.common_trap_meaning,
    example_sentence = excluded.example_sentence,
    tags = excluded.tags,
    updated_at = now()
  returning id into v_lib_id;

  select id into v_existing_card_id
  from public.vocab_cards
  where student_id = v_huy_id
    and lower(trim(word)) = lower(trim('sign up'))
  limit 1;

  if v_existing_card_id is null then
    insert into public.vocab_cards (
      teacher_id, student_id, library_id, word, part_of_speech,
      common_trap_meaning, toeic_meaning, example_sentence,
      source_label, cohort, status, requested_by, next_review_at, mastery_level
    ) values (
      v_owner_id, v_huy_id, v_lib_id,
      'sign up',
      'v',
      'biển báo hướng lên trên (nhầm danh từ ''sign'' là biển hiệu)',
      'đăng ký tham gia (= write one''s name down / register)',
      'Would you like to sign up for the company retreat?',
      'ETS 2022 T1 · Day 02', 'recent', 'approved', 'teacher', now(), 1
    );
  else
    update public.vocab_cards
    set
      library_id = v_lib_id,
      part_of_speech = 'v',
      common_trap_meaning = 'biển báo hướng lên trên (nhầm danh từ ''sign'' là biển hiệu)',
      toeic_meaning = 'đăng ký tham gia (= write one''s name down / register)',
      example_sentence = 'Would you like to sign up for the company retreat?',
      status = 'approved'
    where id = v_existing_card_id;
  end if;

  insert into public.vocab_library (
    word, part_of_speech, toeic_meaning, common_trap_meaning, example_sentence, tags
  ) values (
    'avoid',
    'v',
    'tránh, né tránh không dùng hoặc không làm gì',
    'khoảng trống / vô hiệu (nhầm sang từ ''void'')',
    'I''m trying to avoid sugar.',
    '["Day 02","ETS 2022 T1"]'::jsonb
  )
  on conflict (word_normalized) do update set
    part_of_speech = excluded.part_of_speech,
    toeic_meaning = excluded.toeic_meaning,
    common_trap_meaning = excluded.common_trap_meaning,
    example_sentence = excluded.example_sentence,
    tags = excluded.tags,
    updated_at = now()
  returning id into v_lib_id;

  select id into v_existing_card_id
  from public.vocab_cards
  where student_id = v_huy_id
    and lower(trim(word)) = lower(trim('avoid'))
  limit 1;

  if v_existing_card_id is null then
    insert into public.vocab_cards (
      teacher_id, student_id, library_id, word, part_of_speech,
      common_trap_meaning, toeic_meaning, example_sentence,
      source_label, cohort, status, requested_by, next_review_at, mastery_level
    ) values (
      v_owner_id, v_huy_id, v_lib_id,
      'avoid',
      'v',
      'khoảng trống / vô hiệu (nhầm sang từ ''void'')',
      'tránh, né tránh không dùng hoặc không làm gì',
      'I''m trying to avoid sugar.',
      'ETS 2022 T1 · Day 02', 'recent', 'approved', 'teacher', now(), 1
    );
  else
    update public.vocab_cards
    set
      library_id = v_lib_id,
      part_of_speech = 'v',
      common_trap_meaning = 'khoảng trống / vô hiệu (nhầm sang từ ''void'')',
      toeic_meaning = 'tránh, né tránh không dùng hoặc không làm gì',
      example_sentence = 'I''m trying to avoid sugar.',
      status = 'approved'
    where id = v_existing_card_id;
  end if;

  insert into public.vocab_library (
    word, part_of_speech, toeic_meaning, common_trap_meaning, example_sentence, tags
  ) values (
    'renewal',
    'n',
    'sự gia hạn (tạp chí, hợp đồng, thẻ thành viên)',
    'làm mới lại (nhầm từ loại sang động từ/tính từ ''renewed'')',
    'To receive renewals, please be sure the appropriate box is checked on the magazine order form.',
    '["Day 02","ETS 2022 T1"]'::jsonb
  )
  on conflict (word_normalized) do update set
    part_of_speech = excluded.part_of_speech,
    toeic_meaning = excluded.toeic_meaning,
    common_trap_meaning = excluded.common_trap_meaning,
    example_sentence = excluded.example_sentence,
    tags = excluded.tags,
    updated_at = now()
  returning id into v_lib_id;

  select id into v_existing_card_id
  from public.vocab_cards
  where student_id = v_huy_id
    and lower(trim(word)) = lower(trim('renewal'))
  limit 1;

  if v_existing_card_id is null then
    insert into public.vocab_cards (
      teacher_id, student_id, library_id, word, part_of_speech,
      common_trap_meaning, toeic_meaning, example_sentence,
      source_label, cohort, status, requested_by, next_review_at, mastery_level
    ) values (
      v_owner_id, v_huy_id, v_lib_id,
      'renewal',
      'n',
      'làm mới lại (nhầm từ loại sang động từ/tính từ ''renewed'')',
      'sự gia hạn (tạp chí, hợp đồng, thẻ thành viên)',
      'To receive renewals, please be sure the appropriate box is checked on the magazine order form.',
      'ETS 2022 T1 · Day 02', 'recent', 'approved', 'teacher', now(), 1
    );
  else
    update public.vocab_cards
    set
      library_id = v_lib_id,
      part_of_speech = 'n',
      common_trap_meaning = 'làm mới lại (nhầm từ loại sang động từ/tính từ ''renewed'')',
      toeic_meaning = 'sự gia hạn (tạp chí, hợp đồng, thẻ thành viên)',
      example_sentence = 'To receive renewals, please be sure the appropriate box is checked on the magazine order form.',
      status = 'approved'
    where id = v_existing_card_id;
  end if;

  insert into public.vocab_library (
    word, part_of_speech, toeic_meaning, common_trap_meaning, example_sentence, tags
  ) values (
    'equipment',
    'n',
    'trang thiết bị, dụng cụ cần thiết (máy tính, tai nghe...)',
    'máy móc nhà máy cỡ lớn (không liên tưởng đến đồ văn phòng)',
    'Today''s students work with sophisticated equipment, much of which did not exist in our early days.',
    '["Day 02","ETS 2022 T1"]'::jsonb
  )
  on conflict (word_normalized) do update set
    part_of_speech = excluded.part_of_speech,
    toeic_meaning = excluded.toeic_meaning,
    common_trap_meaning = excluded.common_trap_meaning,
    example_sentence = excluded.example_sentence,
    tags = excluded.tags,
    updated_at = now()
  returning id into v_lib_id;

  select id into v_existing_card_id
  from public.vocab_cards
  where student_id = v_huy_id
    and lower(trim(word)) = lower(trim('equipment'))
  limit 1;

  if v_existing_card_id is null then
    insert into public.vocab_cards (
      teacher_id, student_id, library_id, word, part_of_speech,
      common_trap_meaning, toeic_meaning, example_sentence,
      source_label, cohort, status, requested_by, next_review_at, mastery_level
    ) values (
      v_owner_id, v_huy_id, v_lib_id,
      'equipment',
      'n',
      'máy móc nhà máy cỡ lớn (không liên tưởng đến đồ văn phòng)',
      'trang thiết bị, dụng cụ cần thiết (máy tính, tai nghe...)',
      'Today''s students work with sophisticated equipment, much of which did not exist in our early days.',
      'ETS 2022 T1 · Day 02', 'recent', 'approved', 'teacher', now(), 1
    );
  else
    update public.vocab_cards
    set
      library_id = v_lib_id,
      part_of_speech = 'n',
      common_trap_meaning = 'máy móc nhà máy cỡ lớn (không liên tưởng đến đồ văn phòng)',
      toeic_meaning = 'trang thiết bị, dụng cụ cần thiết (máy tính, tai nghe...)',
      example_sentence = 'Today''s students work with sophisticated equipment, much of which did not exist in our early days.',
      status = 'approved'
    where id = v_existing_card_id;
  end if;

  insert into public.vocab_library (
    word, part_of_speech, toeic_meaning, common_trap_meaning, example_sentence, tags
  ) values (
    'alteration',
    'n',
    'sự chỉnh sửa (đặc biệt là sửa quần áo/vest cho vừa vặn)',
    'sự thay thế người khác (nhầm với ''alternative'')',
    'By the way, any alterations needed for the suit are included in the price.',
    '["Day 02","ETS 2022 T1"]'::jsonb
  )
  on conflict (word_normalized) do update set
    part_of_speech = excluded.part_of_speech,
    toeic_meaning = excluded.toeic_meaning,
    common_trap_meaning = excluded.common_trap_meaning,
    example_sentence = excluded.example_sentence,
    tags = excluded.tags,
    updated_at = now()
  returning id into v_lib_id;

  select id into v_existing_card_id
  from public.vocab_cards
  where student_id = v_huy_id
    and lower(trim(word)) = lower(trim('alteration'))
  limit 1;

  if v_existing_card_id is null then
    insert into public.vocab_cards (
      teacher_id, student_id, library_id, word, part_of_speech,
      common_trap_meaning, toeic_meaning, example_sentence,
      source_label, cohort, status, requested_by, next_review_at, mastery_level
    ) values (
      v_owner_id, v_huy_id, v_lib_id,
      'alteration',
      'n',
      'sự thay thế người khác (nhầm với ''alternative'')',
      'sự chỉnh sửa (đặc biệt là sửa quần áo/vest cho vừa vặn)',
      'By the way, any alterations needed for the suit are included in the price.',
      'ETS 2022 T1 · Day 02', 'recent', 'approved', 'teacher', now(), 1
    );
  else
    update public.vocab_cards
    set
      library_id = v_lib_id,
      part_of_speech = 'n',
      common_trap_meaning = 'sự thay thế người khác (nhầm với ''alternative'')',
      toeic_meaning = 'sự chỉnh sửa (đặc biệt là sửa quần áo/vest cho vừa vặn)',
      example_sentence = 'By the way, any alterations needed for the suit are included in the price.',
      status = 'approved'
    where id = v_existing_card_id;
  end if;

  insert into public.vocab_library (
    word, part_of_speech, toeic_meaning, common_trap_meaning, example_sentence, tags
  ) values (
    'establish',
    'v',
    'thành lập, sáng lập (= found / set up)',
    'ổn định bàn ghế (nhìn nhầm sang ''stable / table'')',
    'JATA was originally established as a vocational school for agriculture.',
    '["Day 02","ETS 2022 T1"]'::jsonb
  )
  on conflict (word_normalized) do update set
    part_of_speech = excluded.part_of_speech,
    toeic_meaning = excluded.toeic_meaning,
    common_trap_meaning = excluded.common_trap_meaning,
    example_sentence = excluded.example_sentence,
    tags = excluded.tags,
    updated_at = now()
  returning id into v_lib_id;

  select id into v_existing_card_id
  from public.vocab_cards
  where student_id = v_huy_id
    and lower(trim(word)) = lower(trim('establish'))
  limit 1;

  if v_existing_card_id is null then
    insert into public.vocab_cards (
      teacher_id, student_id, library_id, word, part_of_speech,
      common_trap_meaning, toeic_meaning, example_sentence,
      source_label, cohort, status, requested_by, next_review_at, mastery_level
    ) values (
      v_owner_id, v_huy_id, v_lib_id,
      'establish',
      'v',
      'ổn định bàn ghế (nhìn nhầm sang ''stable / table'')',
      'thành lập, sáng lập (= found / set up)',
      'JATA was originally established as a vocational school for agriculture.',
      'ETS 2022 T1 · Day 02', 'recent', 'approved', 'teacher', now(), 1
    );
  else
    update public.vocab_cards
    set
      library_id = v_lib_id,
      part_of_speech = 'v',
      common_trap_meaning = 'ổn định bàn ghế (nhìn nhầm sang ''stable / table'')',
      toeic_meaning = 'thành lập, sáng lập (= found / set up)',
      example_sentence = 'JATA was originally established as a vocational school for agriculture.',
      status = 'approved'
    where id = v_existing_card_id;
  end if;

  -- ==========================================================================
  -- PHAN 3: THU MUC "Tuần 1 - Day 02" & 6 GOI BAI TAP (41 CAU ETS 2022 - T1)
  -- ==========================================================================

  select id into v_parent_folder_id
  from public.assignment_folders
  where teacher_id = v_owner_id
    and lower(trim(name)) like '%giai đoạn 1%'
  order by sort_order asc, created_at asc
  limit 1;

  select id into v_folder_id
  from public.assignment_folders
  where teacher_id = v_owner_id
    and lower(trim(name)) = lower(trim('Tuần 1 - Day 02'))
  limit 1;

  if v_folder_id is null then
    insert into public.assignment_folders (teacher_id, name, parent_id, color, sort_order)
    values (v_owner_id, 'Tuần 1 - Day 02', v_parent_folder_id, 'indigo', 20)
    returning id into v_folder_id;
  end if;

  -- --------------------------------------------------------------------------
  -- GOI: B2-01-P5-Walls (7 cau)
  -- --------------------------------------------------------------------------
  select id into v_assign_id
  from public.assignments
  where code = 'B2-01-P5-Walls'
  limit 1;

  if v_assign_id is null then
    insert into public.assignments (
      teacher_id, student_id, folder_id, code, title, type, status,
      time_limit_minutes, show_result_immediately, max_audio_replays, pre_read_seconds,
      track, module_type, assigned_student_ids
    ) values (
      v_owner_id, v_huy_id, v_folder_id,
      'B2-01-P5-Walls',
      'B2-01-P5-Walls · Part 5: 4 Bức tường ngữ pháp (ETS 2022 T1)',
      'weakness_drill',
      'published',
      4,
      true,
      NULL,
      NULL,
      'toeic', 'standard_exam', jsonb_build_array(v_huy_id::text)
    )
    returning id into v_assign_id;
  else
    update public.assignments
    set
      teacher_id = v_owner_id,
      student_id = v_huy_id,
      folder_id = v_folder_id,
      title = 'B2-01-P5-Walls · Part 5: 4 Bức tường ngữ pháp (ETS 2022 T1)',
      type = 'weakness_drill',
      status = 'published',
      time_limit_minutes = 4,
      show_result_immediately = true,
      max_audio_replays = NULL,
      pre_read_seconds = NULL,
      track = 'toeic',
      module_type = 'standard_exam',
      assigned_student_ids = jsonb_build_array(v_huy_id::text)
    where id = v_assign_id;
  end if;

  delete from public.questions where assignment_id = v_assign_id;

  insert into public.questions (
    assignment_id, order_index, part, group_id, source_label,
    passage_text, audio_url, audio_script, question_text, options,
    correct_option, explanation, evidence_sentence
  ) values
  (
    v_assign_id,
    1,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q107',
    NULL,
    NULL,
    NULL,
    'Because of transportation ------- due to winter weather, some conference participants may arrive late.',
    '{"A":"are delayed","B":"to delay","C":"delays","D":"had delayed"}'::jsonb,
    'C',
    'Bức tường 2 (Giới từ + Cụm Danh từ): Sau giới từ ''Because of'' bắt buộc là cụm danh từ → ''transportation delays'' (sự chậm trễ giao thông), kết thúc trước cụm ''due to winter weather''. Cấm chọn động từ chia thì (A, D) hay to-V (B).',
    NULL
  ),
  (
    v_assign_id,
    2,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q113',
    NULL,
    NULL,
    NULL,
    'After ------- the neighborhood, Mr. Park decided not to move his cafe to Thomasville.',
    '{"A":"evaluation","B":"evaluate","C":"evaluating","D":"evaluated"}'::jsonb,
    'C',
    'Bức tường 2 (Giới từ + V-ing): Sau giới từ ''After'' có tân ngữ ''the neighborhood'' đứng ngay phía sau nên dùng dạng chủ động V-ing → ''evaluating'' (sau khi đánh giá khu phố). Cấm chọn ''evaluated''.',
    NULL
  ),
  (
    v_assign_id,
    3,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q106',
    NULL,
    NULL,
    NULL,
    'The factory is ------- located near the train station.',
    '{"A":"regularly","B":"conveniently","C":"brightly","D":"collectively"}'::jsonb,
    'B',
    'Bức tường 4 (be + Adv + V3/ed): Cụm cố định TOEIC ''be conveniently located near...'' (nằm ở vị trí thuận tiện gần nhà ga).',
    NULL
  ),
  (
    v_assign_id,
    4,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q108',
    NULL,
    NULL,
    NULL,
    'Proper maintenance of your heating equipment ensures that small issues can be fixed ------- they become big ones.',
    '{"A":"as a result","B":"in addition","C":"although","D":"before"}'::jsonb,
    'D',
    'Bức tường 2 (Liên từ + S–V): Phía sau là mệnh đề ''they become big ones''. Xét nghĩa: bảo trì đúng cách đảm bảo sự cố nhỏ được sửa TRƯỚC KHI chúng trở thành sự cố lớn → ''before''.',
    NULL
  ),
  (
    v_assign_id,
    5,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q116',
    NULL,
    NULL,
    NULL,
    'Conference attendees will share accommodations ------- they submit a special request for a single room.',
    '{"A":"even","B":"unless","C":"similarly","D":"also"}'::jsonb,
    'B',
    'Bức tường 2 (Liên từ nối 2 mệnh đề): Cần một liên từ nối 2 mệnh đề ''attendees will share...'' và ''they submit...''. Trong 4 phương án chỉ có (B) ''unless'' (trừ khi) là liên từ.',
    NULL
  ),
  (
    v_assign_id,
    6,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q103',
    NULL,
    NULL,
    NULL,
    'Since we had a recent rate change, expect ------- next electricity bill to be slightly lower.',
    '{"A":"you","B":"yours","C":"yourself","D":"your"}'::jsonb,
    'D',
    'Đại từ sở hữu: Trước cụm danh từ ''next electricity bill'' cần tính từ sở hữu → ''your''.',
    NULL
  ),
  (
    v_assign_id,
    7,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q111',
    NULL,
    NULL,
    NULL,
    'Payments made ------- 4:00 P.M. will be processed on the following business day.',
    '{"A":"later","B":"after","C":"than","D":"often"}'::jsonb,
    'B',
    'Giới từ chỉ thời gian: Trước mốc giờ ''4:00 P.M.'' cần giới từ → ''after 4:00 P.M.'' (các khoản thanh toán thực hiện sau 4 giờ chiều).',
    NULL
  );

  -- --------------------------------------------------------------------------
  -- GOI: B2-02-P7-Evidence (3 cau)
  -- --------------------------------------------------------------------------
  select id into v_assign_id
  from public.assignments
  where code = 'B2-02-P7-Evidence'
  limit 1;

  if v_assign_id is null then
    insert into public.assignments (
      teacher_id, student_id, folder_id, code, title, type, status,
      time_limit_minutes, show_result_immediately, max_audio_replays, pre_read_seconds,
      track, module_type, assigned_student_ids
    ) values (
      v_owner_id, v_huy_id, v_folder_id,
      'B2-02-P7-Evidence',
      'B2-02-P7-Evidence · Part 7: Đối chiếu bằng chứng (ETS 2022 T1 Q156–158)',
      'weakness_drill',
      'published',
      4,
      true,
      NULL,
      NULL,
      'toeic', 'standard_exam', jsonb_build_array(v_huy_id::text)
    )
    returning id into v_assign_id;
  else
    update public.assignments
    set
      teacher_id = v_owner_id,
      student_id = v_huy_id,
      folder_id = v_folder_id,
      title = 'B2-02-P7-Evidence · Part 7: Đối chiếu bằng chứng (ETS 2022 T1 Q156–158)',
      type = 'weakness_drill',
      status = 'published',
      time_limit_minutes = 4,
      show_result_immediately = true,
      max_audio_replays = NULL,
      pre_read_seconds = NULL,
      track = 'toeic',
      module_type = 'standard_exam',
      assigned_student_ids = jsonb_build_array(v_huy_id::text)
    where id = v_assign_id;
  end if;

  delete from public.questions where assignment_id = v_assign_id;

  insert into public.questions (
    assignment_id, order_index, part, group_id, source_label,
    passage_text, audio_url, audio_script, question_text, options,
    correct_option, explanation, evidence_sentence
  ) values
  (
    v_assign_id,
    1,
    7,
    'ETS2022-T1-P7-156-158',
    'ETS 2022 - Test 1 - Q156',
    'Monorail Coming to Sudbury

(4 Feb.)—Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city''s commercial district to the airport. — [1] —. Funding for the system is drawn from a combination of public agencies and private investors. — [2] —. Ticket sales for the monorail will also provide a new source of revenue for the city. — [3] —. Construction is slated to begin in early June and is expected to be completed within four years. — [4] —.',
    NULL,
    NULL,
    'What kind of business most likely is Saenger, Inc.?',
    '{"A":"A construction firm","B":"A real estate agency","C":"A cargo-handling company","D":"A financial services provider"}'::jsonb,
    'A',
    'Paraphrase: ''selected ... to build a monorail system'' (được chọn để xây dựng hệ thống tàu điện một ray) → Saenger, Inc. là ''A construction firm'' (công ty xây dựng).',
    'Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city''s commercial district to the airport.'
  ),
  (
    v_assign_id,
    2,
    7,
    'ETS2022-T1-P7-156-158',
    'ETS 2022 - Test 1 - Q157',
    'Monorail Coming to Sudbury

(4 Feb.)—Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city''s commercial district to the airport. — [1] —. Funding for the system is drawn from a combination of public agencies and private investors. — [2] —. Ticket sales for the monorail will also provide a new source of revenue for the city. — [3] —. Construction is slated to begin in early June and is expected to be completed within four years. — [4] —.',
    NULL,
    NULL,
    'What is indicated about the monorail?',
    '{"A":"It needs more funding from investors.","B":"It will take years to finish.","C":"It was proposed by airport officials.","D":"It offers discounted tickets to city residents."}'::jsonb,
    'B',
    'Paraphrase: ''expected to be completed within four years'' (dự kiến hoàn thành trong vòng 4 năm) = ''It will take years to finish''. Bẫy (A) lặp chữ ''funding / investors'' nhưng bài chỉ nói vốn đến từ đâu chứ không nói thiếu vốn.',
    'Construction is slated to begin in early June and is expected to be completed within four years.'
  ),
  (
    v_assign_id,
    3,
    7,
    'ETS2022-T1-P7-156-158',
    'ETS 2022 - Test 1 - Q158',
    'Monorail Coming to Sudbury

(4 Feb.)—Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city''s commercial district to the airport. — [1] —. Funding for the system is drawn from a combination of public agencies and private investors. — [2] —. Ticket sales for the monorail will also provide a new source of revenue for the city. — [3] —. Construction is slated to begin in early June and is expected to be completed within four years. — [4] —.',
    NULL,
    NULL,
    'In which of the positions marked [1], [2], [3], and [4] does the following sentence best belong?
"Along the way, the line will stop at nine stations."',
    '{"A":"[1]","B":"[2]","C":"[3]","D":"[4]"}'::jsonb,
    'A',
    'Cụm ''Along the way'' (dọc theo tuyến đường) nối trực tiếp với câu ngay trước [1] đang mô tả lộ trình nối từ khu thương mại tới sân bay. Các vị trí [2], [3], [4] đều đã chuyển sang chủ đề vốn, doanh thu và tiến độ.',
    'Ottawa-based Saenger, Inc., has been selected by the city of Sudbury to build a monorail system that will connect the city''s commercial district to the airport.'
  );

  -- --------------------------------------------------------------------------
  -- GOI: B2-03-P2-RealETS (6 cau)
  -- --------------------------------------------------------------------------
  select id into v_assign_id
  from public.assignments
  where code = 'B2-03-P2-RealETS'
  limit 1;

  if v_assign_id is null then
    insert into public.assignments (
      teacher_id, student_id, folder_id, code, title, type, status,
      time_limit_minutes, show_result_immediately, max_audio_replays, pre_read_seconds,
      track, module_type, assigned_student_ids
    ) values (
      v_owner_id, v_huy_id, v_folder_id,
      'B2-03-P2-RealETS',
      'B2-03-P2-RealETS · Part 2: Bẫy lặp từ, Cận âm & Gián tiếp (ETS 2022 T1)',
      'weakness_drill',
      'published',
      5,
      true,
      1,
      NULL,
      'toeic', 'standard_exam', jsonb_build_array(v_huy_id::text)
    )
    returning id into v_assign_id;
  else
    update public.assignments
    set
      teacher_id = v_owner_id,
      student_id = v_huy_id,
      folder_id = v_folder_id,
      title = 'B2-03-P2-RealETS · Part 2: Bẫy lặp từ, Cận âm & Gián tiếp (ETS 2022 T1)',
      type = 'weakness_drill',
      status = 'published',
      time_limit_minutes = 5,
      show_result_immediately = true,
      max_audio_replays = 1,
      pre_read_seconds = NULL,
      track = 'toeic',
      module_type = 'standard_exam',
      assigned_student_ids = jsonb_build_array(v_huy_id::text)
    where id = v_assign_id;
  end if;

  delete from public.questions where assignment_id = v_assign_id;

  insert into public.questions (
    assignment_id, order_index, part, group_id, source_label,
    passage_text, audio_url, audio_script, question_text, options,
    correct_option, explanation, evidence_sentence
  ) values
  (
    v_assign_id,
    1,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q19',
    NULL,
    NULL,
    'M-Au: Could you check to see if that monitor is plugged in?
M-Cn: (A) I didn''t send them yet.
(B) A longer power cord.
(C) Do you want me to check them all?',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'C',
    'Câu nhờ vả ''Could you check...?'' → (C) đáp lại gián tiếp bằng cách hỏi lại xác nhận phạm vi thực hiện (''Bạn có muốn tôi kiểm tra tất cả chúng không?''). Bẫy (B) liên tưởng chủ đề ''plugged in'' ↔ ''power cord''.',
    NULL
  ),
  (
    v_assign_id,
    2,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q23',
    NULL,
    NULL,
    'M-Cn: Your presentation''s being reviewed at today''s managers'' meeting.
W-Br: (A) I didn''t have much time to complete it.
(B) Next slide, please.
(C) That movie had great reviews.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'A',
    'Câu trần thuật thông báo bài thuyết trình sắp được xem xét → (A) phản hồi tự nhiên (''Tôi không có nhiều thời gian để hoàn thiện nó''). Bẫy (B) liên tưởng ''presentation'' ↔ ''slide'', bẫy (C) lặp gốc từ ''reviewed'' ↔ ''reviews''.',
    NULL
  ),
  (
    v_assign_id,
    3,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q24',
    NULL,
    NULL,
    'W-Br: Don''t you carry these shoes in red?
M-Au: (A) I''ll lift from this end.
(B) There''s a new shipment coming tomorrow.
(C) I have time to read it now.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'B',
    'Câu hỏi phủ định (''carry'' ở cửa hàng = có bán/có sẵn mẫu) → (B) trả lời gián tiếp báo hết hàng hôm nay, ngày mai có lô hàng mới về. Bẫy (A) nhầm nghĩa ''carry'' = ''lift'' (nhấc/bê), bẫy (C) đồng âm ''red'' ↔ ''read''.',
    NULL
  ),
  (
    v_assign_id,
    4,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q25',
    NULL,
    NULL,
    'W-Am: Would you like to have lunch with the clients?
M-Cn: (A) About a three-hour flight.
(B) The first stage of the project.
(C) Sure, we can go to the café downstairs.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'C',
    'Lời mời ''Would you like...'' (KHÔNG có ''or'') → (C) đồng ý kèm gợi ý địa điểm ăn trưa. Bẫy (A) cận âm ''clients'' ↔ ''flight''.',
    NULL
  ),
  (
    v_assign_id,
    5,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q26',
    NULL,
    NULL,
    'M-Au: How about hiring an event planner to organize the holiday party?
W-Br: (A) I think it''s on the lower shelf.
(B) Sure, I''d love to attend.
(C) There''s not much money in the budget.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'C',
    'Câu đề xuất ''How about hiring...?'' → (C) từ chối gián tiếp bằng lý do ngân sách không còn nhiều tiền. Bẫy (B) ''Sure, I''d love to attend'' là bẫy liên tưởng ''party'' ↔ ''attend'' (người nói đang bàn thuê người tổ chức chứ không phải mời dự tiệc).',
    NULL
  ),
  (
    v_assign_id,
    6,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q28',
    NULL,
    NULL,
    'W-Am: David trained the interns to use the company database, didn''t he?
M-Cn: (A) Actually, it was Hillary.
(B) An internal audit.
(C) He''s good company.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'A',
    'Câu hỏi đuôi xác nhận thông tin (''didn''t he?'') → (A) đính chính bằng từ đảo chiều ''Actually, it was Hillary''. Bẫy (B) cận âm ''interns'' ↔ ''internal'', bẫy (C) lặp từ khác nghĩa ''company'' (công ty vs bạn đồng hành).',
    NULL
  );

  -- --------------------------------------------------------------------------
  -- GOI: B2-04-P3-8sLock (6 cau)
  -- --------------------------------------------------------------------------
  select id into v_assign_id
  from public.assignments
  where code = 'B2-04-P3-8sLock'
  limit 1;

  if v_assign_id is null then
    insert into public.assignments (
      teacher_id, student_id, folder_id, code, title, type, status,
      time_limit_minutes, show_result_immediately, max_audio_replays, pre_read_seconds,
      track, module_type, assigned_student_ids
    ) values (
      v_owner_id, v_huy_id, v_folder_id,
      'B2-04-P3-8sLock',
      'B2-04-P3-8sLock · Part 3: Đọc trước 8s & Paraphrase (ETS 2022 T1 Q38–43)',
      'weakness_drill',
      'published',
      6,
      true,
      1,
      12,
      'toeic', 'standard_exam', jsonb_build_array(v_huy_id::text)
    )
    returning id into v_assign_id;
  else
    update public.assignments
    set
      teacher_id = v_owner_id,
      student_id = v_huy_id,
      folder_id = v_folder_id,
      title = 'B2-04-P3-8sLock · Part 3: Đọc trước 8s & Paraphrase (ETS 2022 T1 Q38–43)',
      type = 'weakness_drill',
      status = 'published',
      time_limit_minutes = 6,
      show_result_immediately = true,
      max_audio_replays = 1,
      pre_read_seconds = 12,
      track = 'toeic',
      module_type = 'standard_exam',
      assigned_student_ids = jsonb_build_array(v_huy_id::text)
    where id = v_assign_id;
  end if;

  delete from public.questions where assignment_id = v_assign_id;

  insert into public.questions (
    assignment_id, order_index, part, group_id, source_label,
    passage_text, audio_url, audio_script, question_text, options,
    correct_option, explanation, evidence_sentence
  ) values
  (
    v_assign_id,
    1,
    3,
    'ETS2022-T1-P3-38-40',
    'ETS 2022 - Test 1 - Q38',
    NULL,
    NULL,
    'M-Cn: Welcome to Business Suit Outlet. How can I help you?
W-Br: Hello. I''m interviewing for a job next week, and I wanted to buy a new suit.
M-Cn: Congratulations! Do you have anything particular in mind?
W-Br: Well, there''s one in your display window that looks nice. But I don''t really like the color...
M-Cn: That one only comes in black. But we do have suits in other colors that are fashionable and appropriate for business.
W-Br: OK. I can only spend 150 dollars, and I''d like a style similar to the one in the window.
M-Cn: Let me show you some suits in that price range. By the way, any alterations needed for the suit are included in the price.',
    'What does the woman need a suit for?',
    '{"A":"A job interview","B":"A fashion show","C":"A family celebration","D":"A television appearance"}'::jsonb,
    'A',
    'Thông tin nằm ngay đầu băng (25% đầu): ''I''m interviewing for a job next week'' = ''A job interview''.',
    'Hello. I''m interviewing for a job next week, and I wanted to buy a new suit.'
  ),
  (
    v_assign_id,
    2,
    3,
    'ETS2022-T1-P3-38-40',
    'ETS 2022 - Test 1 - Q39',
    NULL,
    NULL,
    'M-Cn: Welcome to Business Suit Outlet. How can I help you?
W-Br: Hello. I''m interviewing for a job next week, and I wanted to buy a new suit.
M-Cn: Congratulations! Do you have anything particular in mind?
W-Br: Well, there''s one in your display window that looks nice. But I don''t really like the color...
M-Cn: That one only comes in black. But we do have suits in other colors that are fashionable and appropriate for business.
W-Br: OK. I can only spend 150 dollars, and I''d like a style similar to the one in the window.
M-Cn: Let me show you some suits in that price range. By the way, any alterations needed for the suit are included in the price.',
    'What does the woman dislike about a suit on display?',
    '{"A":"The fabric","B":"The price","C":"The style","D":"The color"}'::jsonb,
    'D',
    'Bẫy đảo chiều nhẹ sau chữ ''But'': bộ vest trên tủ kính trông đẹp, NHƯNG cô ấy không thích màu sắc (''don''t really like the color'').',
    'Well, there''s one in your display window that looks nice. But I don''t really like the color...'
  ),
  (
    v_assign_id,
    3,
    3,
    'ETS2022-T1-P3-38-40',
    'ETS 2022 - Test 1 - Q40',
    NULL,
    NULL,
    'M-Cn: Welcome to Business Suit Outlet. How can I help you?
W-Br: Hello. I''m interviewing for a job next week, and I wanted to buy a new suit.
M-Cn: Congratulations! Do you have anything particular in mind?
W-Br: Well, there''s one in your display window that looks nice. But I don''t really like the color...
M-Cn: That one only comes in black. But we do have suits in other colors that are fashionable and appropriate for business.
W-Br: OK. I can only spend 150 dollars, and I''d like a style similar to the one in the window.
M-Cn: Let me show you some suits in that price range. By the way, any alterations needed for the suit are included in the price.',
    'What does the man say that the price includes?',
    '{"A":"Some accessories","B":"Alterations","C":"Sales tax","D":"Delivery"}'::jsonb,
    'B',
    'Thông tin nằm ở câu cuối đoạn băng: ''any alterations needed for the suit are included in the price'' (mọi chỉnh sửa quần áo đều đã tính trong giá).',
    'By the way, any alterations needed for the suit are included in the price.'
  ),
  (
    v_assign_id,
    4,
    3,
    'ETS2022-T1-P3-41-43',
    'ETS 2022 - Test 1 - Q41',
    NULL,
    NULL,
    'W-Br: Ellenville Public Library. How can I help you?
M-Cn: Hi, I''m calling from the company Grover and James. We''re interested in filming a scene for a movie in the lobby of the library. Its historic architecture is just what we''re looking for.
W-Br: Well... we actually had a film shoot in our library last year. And the thing is... they said it would take one day and it ended up taking three. I''m concerned that will happen again.
M-Cn: I understand, but this is a very short scene.
W-Br: Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.',
    'What kind of a business does the man most likely work for?',
    '{"A":"A legal consulting firm","B":"An architecture firm","C":"A film production company","D":"A book publishing company"}'::jsonb,
    'C',
    'Thông tin đầu băng: người nam muốn quay cảnh phim (''filming a scene for a movie'') → ''A film production company''. Cẩn thận bẫy từ nguyên văn (B) lặp chữ ''architecture''.',
    'We''re interested in filming a scene for a movie in the lobby of the library.'
  ),
  (
    v_assign_id,
    5,
    3,
    'ETS2022-T1-P3-41-43',
    'ETS 2022 - Test 1 - Q42',
    NULL,
    NULL,
    'W-Br: Ellenville Public Library. How can I help you?
M-Cn: Hi, I''m calling from the company Grover and James. We''re interested in filming a scene for a movie in the lobby of the library. Its historic architecture is just what we''re looking for.
W-Br: Well... we actually had a film shoot in our library last year. And the thing is... they said it would take one day and it ended up taking three. I''m concerned that will happen again.
M-Cn: I understand, but this is a very short scene.
W-Br: Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.',
    'What does the woman say she is concerned about?',
    '{"A":"The length of a project","B":"The cost of an order","C":"The opinion of the public","D":"The skills of some workers"}'::jsonb,
    'A',
    'Paraphrase: năm ngoái nói quay 1 ngày nhưng kéo dài thành 3 ngày → lo ngại về thời lượng/độ dài dự án (''The length of a project'').',
    'And the thing is... they said it would take one day and it ended up taking three. I''m concerned that will happen again.'
  ),
  (
    v_assign_id,
    6,
    3,
    'ETS2022-T1-P3-41-43',
    'ETS 2022 - Test 1 - Q43',
    NULL,
    NULL,
    'W-Br: Ellenville Public Library. How can I help you?
M-Cn: Hi, I''m calling from the company Grover and James. We''re interested in filming a scene for a movie in the lobby of the library. Its historic architecture is just what we''re looking for.
W-Br: Well... we actually had a film shoot in our library last year. And the thing is... they said it would take one day and it ended up taking three. I''m concerned that will happen again.
M-Cn: I understand, but this is a very short scene.
W-Br: Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.',
    'What does the woman agree to let the man do?',
    '{"A":"Submit an application","B":"Speak at a meeting","C":"Review some books","D":"Measure a space"}'::jsonb,
    'B',
    'Paraphrase ở câu cuối băng: cho 10 phút đầu cuộc họp hội đồng để trình bày chi tiết (''give you ten minutes ... to give us the details'') = ''Speak at a meeting''.',
    'Well, we have a board meeting here next week. I could give you ten minutes at the beginning to give us the details.'
  );

  -- --------------------------------------------------------------------------
  -- GOI: B2-05-MiniTest-Exit (10 cau)
  -- --------------------------------------------------------------------------
  select id into v_assign_id
  from public.assignments
  where code = 'B2-05-MiniTest-Exit'
  limit 1;

  if v_assign_id is null then
    insert into public.assignments (
      teacher_id, student_id, folder_id, code, title, type, status,
      time_limit_minutes, show_result_immediately, max_audio_replays, pre_read_seconds,
      track, module_type, assigned_student_ids
    ) values (
      v_owner_id, v_huy_id, v_folder_id,
      'B2-05-MiniTest-Exit',
      'B2-05-MiniTest-Exit · Mini-Test chốt Buổi 2 (ETS 2022 T1 – 10 câu)',
      'mini_test',
      'published',
      7,
      true,
      1,
      NULL,
      'toeic', 'standard_exam', jsonb_build_array(v_huy_id::text)
    )
    returning id into v_assign_id;
  else
    update public.assignments
    set
      teacher_id = v_owner_id,
      student_id = v_huy_id,
      folder_id = v_folder_id,
      title = 'B2-05-MiniTest-Exit · Mini-Test chốt Buổi 2 (ETS 2022 T1 – 10 câu)',
      type = 'mini_test',
      status = 'published',
      time_limit_minutes = 7,
      show_result_immediately = true,
      max_audio_replays = 1,
      pre_read_seconds = NULL,
      track = 'toeic',
      module_type = 'standard_exam',
      assigned_student_ids = jsonb_build_array(v_huy_id::text)
    where id = v_assign_id;
  end if;

  delete from public.questions where assignment_id = v_assign_id;

  insert into public.questions (
    assignment_id, order_index, part, group_id, source_label,
    passage_text, audio_url, audio_script, question_text, options,
    correct_option, explanation, evidence_sentence
  ) values
  (
    v_assign_id,
    1,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q27',
    NULL,
    NULL,
    'M-Cn: Isn''t that carmaker planning to start exporting electric cars?
W-Am: (A) Yes, I''ve heard that''s the plan.
(B) A ticket to next year''s car show.
(C) Congratulations on your promotion!',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'A',
    'Câu hỏi phủ định xác nhận thông tin (''Isn''t that carmaker planning...?'') → (A) xác nhận đúng kế hoạch. Bẫy (B) lặp từ ''car/cars''.',
    NULL
  ),
  (
    v_assign_id,
    2,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q30',
    NULL,
    NULL,
    'W-Am: Have you arranged a ride to take us to the convention center, or should I?
M-Au: (A) Unfortunately, there isn''t an extra bag.
(B) I don''t have the phone number for the taxi service.
(C) We''ve accepted credit cards before.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'B',
    'Câu hỏi lựa chọn có ''or'' (''Have you arranged a ride..., or should I?'') → (B) trả lời gián tiếp rằng mình chưa đặt được vì không có số hãng taxi (tức nhờ người kia đặt giúp).',
    NULL
  ),
  (
    v_assign_id,
    3,
    2,
    NULL,
    'ETS 2022 - Test 1 - Q31',
    NULL,
    NULL,
    'M-Cn: These purchases should have been entered on your expense report.
W-Br: (A) No thanks, I don''t need anything from the store.
(B) The entrance is on Thirty-First Street.
(C) I thought I had until Friday to do that.',
    'Listen to the question and choose the best response.',
    '{"A":"(A)","B":"(B)","C":"(C)"}'::jsonb,
    'C',
    'Câu trần thuật nhắc nhở lẽ ra đã phải nhập chi phí vào báo cáo → (C) giải thích lý do chưa nhập (''Tôi tưởng mình có hạn đến tận thứ Sáu''). Bẫy (A) liên tưởng ''purchases'' ↔ ''store'', bẫy (B) cận âm/cùng gốc ''entered'' ↔ ''entrance''.',
    NULL
  ),
  (
    v_assign_id,
    4,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q102',
    NULL,
    NULL,
    NULL,
    'Income levels are rising in the ------- and surrounding areas.',
    '{"A":"family","B":"world","C":"company","D":"city"}'::jsonb,
    'D',
    'Từ vựng ngữ cảnh: ''in the city and surrounding areas'' (trong thành phố và các khu vực lân cận).',
    NULL
  ),
  (
    v_assign_id,
    5,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q104',
    NULL,
    NULL,
    NULL,
    'Hotel guests have a lovely view of the ocean ------- the south-facing windows.',
    '{"A":"up","B":"except","C":"onto","D":"through"}'::jsonb,
    'D',
    'Giới từ ngữ cảnh: ngắm khung cảnh đại dương QUA những khung cửa sổ hướng nam → ''through the south-facing windows''.',
    NULL
  ),
  (
    v_assign_id,
    6,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q110',
    NULL,
    NULL,
    NULL,
    'The Copley Corporation is frequently ------- as a company that employs workers from all over the world.',
    '{"A":"recognized","B":"permitted","C":"prepared","D":"controlled"}'::jsonb,
    'A',
    'Collocation TOEIC: ''be recognized as...'' (được công nhận/biết đến là một công ty tuyển nhân viên từ khắp thế giới).',
    NULL
  ),
  (
    v_assign_id,
    7,
    7,
    'ETS2022-T1-P7-168-171',
    'ETS 2022 - Test 1 - Q168',
    'March 29

Dr. Maritza Geerlings
Poseidonstraat 392
Paramaribo
Suriname

Dear Dr. Geerlings,

I am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today''s students work with sophisticated equipment, much of which did not exist in our early days.

To reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.

The renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.

Sincerely,
Audley Bartlett
Vice President for Academic Affairs,
Jamaican Agricultural Training Academy',
    NULL,
    NULL,
    'What is one purpose of the letter?',
    '{"A":"To announce a name change","B":"To honor distinguished alumni","C":"To suggest revisions to a curriculum","D":"To list an individual''s accomplishments"}'::jsonb,
    'A',
    'Paraphrase: ''approved a proposal ... to rename the institution'' = ''To announce a name change'' (thông báo đổi tên trường).',
    'To reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology.'
  ),
  (
    v_assign_id,
    8,
    7,
    'ETS2022-T1-P7-168-171',
    'ETS 2022 - Test 1 - Q169',
    'March 29

Dr. Maritza Geerlings
Poseidonstraat 392
Paramaribo
Suriname

Dear Dr. Geerlings,

I am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today''s students work with sophisticated equipment, much of which did not exist in our early days.

To reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.

The renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.

Sincerely,
Audley Bartlett
Vice President for Academic Affairs,
Jamaican Agricultural Training Academy',
    NULL,
    NULL,
    'The word "established" in paragraph 1, line 3, is closest in meaning to',
    '{"A":"affected","B":"founded","C":"confirmed","D":"settled"}'::jsonb,
    'B',
    'Từ đồng nghĩa ngữ cảnh: ''originally established as a vocational school'' (ban đầu được thành lập như một trường dạy nghề) → ''established'' = ''founded'' (thành lập).',
    'As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management.'
  ),
  (
    v_assign_id,
    9,
    7,
    'ETS2022-T1-P7-168-171',
    'ETS 2022 - Test 1 - Q170',
    'March 29

Dr. Maritza Geerlings
Poseidonstraat 392
Paramaribo
Suriname

Dear Dr. Geerlings,

I am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today''s students work with sophisticated equipment, much of which did not exist in our early days.

To reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.

The renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.

Sincerely,
Audley Bartlett
Vice President for Academic Affairs,
Jamaican Agricultural Training Academy',
    NULL,
    NULL,
    'What is suggested about Dr. Geerlings?',
    '{"A":"She plans to attend JATA''s anniversary celebration.","B":"She has taught courses in cybersecurity.","C":"She can take part in JATA''s logo design contest.","D":"She served on JATA''s Board of Trustees."}'::jsonb,
    'C',
    'Suy luận từ 2 chi tiết: (1) Dr. Geerlings là giảng viên của trường (''years of service on the faculty''), (2) ''All students and faculty members, both current and former, are invited to participate in a logo design contest'' → cô ấy có thể tham gia cuộc thi thiết kế logo (''take part in'' = ''participate in'').',
    'All students and faculty members, both current and former, are invited to participate in a logo design contest.'
  ),
  (
    v_assign_id,
    10,
    7,
    'ETS2022-T1-P7-168-171',
    'ETS 2022 - Test 1 - Q171',
    'March 29

Dr. Maritza Geerlings
Poseidonstraat 392
Paramaribo
Suriname

Dear Dr. Geerlings,

I am writing to thank you for your years of service on the faculty of the Jamaican Agricultural Training Academy (JATA) and to let you know about some exciting developments. As you know, JATA was originally established as a vocational school for agriculture but now offers courses in a varied array of disciplines, including cybersecurity, electrical engineering, and health information management. Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today''s students work with sophisticated equipment, much of which did not exist in our early days.

To reflect these and other significant changes that JATA has undergone over time, the Board of Trustees has approved a proposal by the Faculty Senate to rename the institution the Caribbean Academy of Science and Technology. As a result, a new institutional logo will be adopted. All students and faculty members, both current and former, are invited to participate in a logo design contest. Information about the contest will be forthcoming.

The renaming ceremony and the introduction of the new logo will take place at 11 A.M. on 1 June, the twentieth anniversary of the institution. We hope you will be able to join us.

Sincerely,
Audley Bartlett
Vice President for Academic Affairs,
Jamaican Agricultural Training Academy',
    NULL,
    NULL,
    'What is NOT indicated about JATA in the letter?',
    '{"A":"Its professors live on campus.","B":"Its students have access to modern equipment.","C":"It will be twenty years old on June 1.","D":"It is attended by international students."}'::jsonb,
    'A',
    'Câu hỏi NOT: Loại (B) vì có ''sophisticated equipment'', loại (C) vì có ''1 June, the twentieth anniversary'', loại (D) vì có ''students from across the Americas and Europe''. Chi tiết không hề được nhắc đến là (A) giáo sư sống trong khuôn viên trường.',
    'Our student body, which for the first ten years consisted almost exclusively of locals, is now culturally diverse, with students from across the Americas and Europe. Today''s students work with sophisticated equipment, much of which did not exist in our early days.'
  );

  -- --------------------------------------------------------------------------
  -- GOI: HW2-01-Mixed-ETS (9 cau)
  -- --------------------------------------------------------------------------
  select id into v_assign_id
  from public.assignments
  where code = 'HW2-01-Mixed-ETS'
  limit 1;

  if v_assign_id is null then
    insert into public.assignments (
      teacher_id, student_id, folder_id, code, title, type, status,
      time_limit_minutes, show_result_immediately, max_audio_replays, pre_read_seconds,
      track, module_type, assigned_student_ids
    ) values (
      v_owner_id, v_huy_id, v_folder_id,
      'HW2-01-Mixed-ETS',
      'HW2-01-Mixed-ETS · BTVN: Part 5 Từ vựng + Part 3 Đọc trước 10s (ETS 2022 T1)',
      'micro_homework',
      'published',
      9,
      true,
      1,
      10,
      'toeic', 'standard_exam', jsonb_build_array(v_huy_id::text)
    )
    returning id into v_assign_id;
  else
    update public.assignments
    set
      teacher_id = v_owner_id,
      student_id = v_huy_id,
      folder_id = v_folder_id,
      title = 'HW2-01-Mixed-ETS · BTVN: Part 5 Từ vựng + Part 3 Đọc trước 10s (ETS 2022 T1)',
      type = 'micro_homework',
      status = 'published',
      time_limit_minutes = 9,
      show_result_immediately = true,
      max_audio_replays = 1,
      pre_read_seconds = 10,
      track = 'toeic',
      module_type = 'standard_exam',
      assigned_student_ids = jsonb_build_array(v_huy_id::text)
    where id = v_assign_id;
  end if;

  delete from public.questions where assignment_id = v_assign_id;

  insert into public.questions (
    assignment_id, order_index, part, group_id, source_label,
    passage_text, audio_url, audio_script, question_text, options,
    correct_option, explanation, evidence_sentence
  ) values
  (
    v_assign_id,
    1,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q112',
    NULL,
    NULL,
    NULL,
    'Greenfiddle Water Treatment hires engineers who have ------- mathematics skills.',
    '{"A":"adjusted","B":"advanced","C":"eager","D":"faithful"}'::jsonb,
    'B',
    'Collocation TOEIC: ''advanced mathematics skills'' (kỹ năng toán học nâng cao).',
    NULL
  ),
  (
    v_assign_id,
    2,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q118',
    NULL,
    NULL,
    NULL,
    'Donations to the Natusi Wildlife Reserve rise when consumers feel ------- about the economy.',
    '{"A":"careful","B":"helpful","C":"confident","D":"durable"}'::jsonb,
    'C',
    'Từ vựng ngữ cảnh: ''feel confident about the economy'' (cảm thấy tự tin/lạc quan về nền kinh tế) nên đóng góp cho quỹ tăng lên.',
    NULL
  ),
  (
    v_assign_id,
    3,
    5,
    NULL,
    'ETS 2022 - Test 1 - Q128',
    NULL,
    NULL,
    NULL,
    'Mr. Tanaka''s team worked ------- for months to secure a lucrative government contract.',
    '{"A":"readily","B":"diligently","C":"curiously","D":"extremely"}'::jsonb,
    'B',
    'Collocation trạng từ: ''work diligently'' (làm việc chăm chỉ, miệt mài trong nhiều tháng để giành hợp đồng chính phủ).',
    NULL
  ),
  (
    v_assign_id,
    4,
    3,
    'ETS2022-T1-P3-44-46',
    'ETS 2022 - Test 1 - Q44',
    NULL,
    NULL,
    'M-Au: Excuse me, I''m looking for Axel Schmidt''s painting titled The Tulips.
W-Am: Unfortunately, his paintings aren''t on display. But it''s just temporary—we''re putting new flooring in that gallery. If you come back in a couple of weeks, the floors will be done, and you can see all of Schmidt''s artwork.
M-Au: Oh, that''s too bad. I really wanted to see that painting.
W-Am: I''m sorry about that. But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!',
    'Who most likely is Axel Schmidt?',
    '{"A":"A store manager","B":"A construction worker","C":"A journalist","D":"An artist"}'::jsonb,
    'D',
    'Thông tin đầu băng: người nam hỏi bức tranh (''painting titled The Tulips'') của Axel Schmidt → ông ấy là họa sĩ (''An artist'').',
    'Excuse me, I''m looking for Axel Schmidt''s painting titled The Tulips.'
  ),
  (
    v_assign_id,
    5,
    3,
    'ETS2022-T1-P3-44-46',
    'ETS 2022 - Test 1 - Q45',
    NULL,
    NULL,
    'M-Au: Excuse me, I''m looking for Axel Schmidt''s painting titled The Tulips.
W-Am: Unfortunately, his paintings aren''t on display. But it''s just temporary—we''re putting new flooring in that gallery. If you come back in a couple of weeks, the floors will be done, and you can see all of Schmidt''s artwork.
M-Au: Oh, that''s too bad. I really wanted to see that painting.
W-Am: I''m sorry about that. But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!',
    'What renovation does the woman mention?',
    '{"A":"Some walls are being painted.","B":"Some floors are being replaced.","C":"Some windows are being installed.","D":"Some light fixtures are being repaired."}'::jsonb,
    'B',
    'Paraphrase: ''we''re putting new flooring'' = ''Some floors are being replaced'' (đang thay sàn mới).',
    'But it''s just temporary—we''re putting new flooring in that gallery.'
  ),
  (
    v_assign_id,
    6,
    3,
    'ETS2022-T1-P3-44-46',
    'ETS 2022 - Test 1 - Q46',
    NULL,
    NULL,
    'M-Au: Excuse me, I''m looking for Axel Schmidt''s painting titled The Tulips.
W-Am: Unfortunately, his paintings aren''t on display. But it''s just temporary—we''re putting new flooring in that gallery. If you come back in a couple of weeks, the floors will be done, and you can see all of Schmidt''s artwork.
M-Au: Oh, that''s too bad. I really wanted to see that painting.
W-Am: I''m sorry about that. But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!',
    'What does the woman encourage the man to do?',
    '{"A":"Visit a gift shop","B":"Send a package","C":"Wait for a bus","D":"Take a photograph"}'::jsonb,
    'A',
    'Thông tin cuối băng: gợi ý mua đồ lưu niệm có in bức tranh đó ở cửa hàng quà tặng → ''Visit a gift shop'' (ôn luôn từ ''feature'' = có/in hình đặc trưng).',
    'But we sell items featuring that painting in the gift shop. You could buy a souvenir so you could enjoy The Tulips every day!'
  ),
  (
    v_assign_id,
    7,
    3,
    'ETS2022-T1-P3-56-58',
    'ETS 2022 - Test 1 - Q56',
    NULL,
    NULL,
    'M-Au: I have a question about a customer''s prescription—he''s... oh, I''m sorry. I see you''re busy.
W-Am: I don''t have much to do.
M-Au: His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.
W-Am: Our weekly delivery arrives early tomorrow morning. Go ahead and give him the fifteen, and ask him to please come back for the rest. It''s allergy season, so we''re selling a lot of that medicine.
M-Au: Then maybe we should increase the number of bottles in our next order from the distributor.',
    'What does the woman imply when she says, "I don''t have much to do"?',
    '{"A":"She has time to help.","B":"She plans to leave work early.","C":"Her computer is not working.","D":"She has not received an assignment."}'::jsonb,
    'A',
    'Câu hỏi ngụ ý (Implied Meaning): Người nam xin lỗi vì tưởng cô ấy đang bận (''I see you''re busy''), cô ấy đáp ''Tôi không có nhiều việc lắm đâu'' để ngụ ý rằng cô ấy rảnh và có thể giúp (''She has time to help'').',
    'I have a question about a customer''s prescription—he''s... oh, I''m sorry. I see you''re busy. I don''t have much to do.'
  ),
  (
    v_assign_id,
    8,
    3,
    'ETS2022-T1-P3-56-58',
    'ETS 2022 - Test 1 - Q57',
    NULL,
    NULL,
    'M-Au: I have a question about a customer''s prescription—he''s... oh, I''m sorry. I see you''re busy.
W-Am: I don''t have much to do.
M-Au: His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.
W-Am: Our weekly delivery arrives early tomorrow morning. Go ahead and give him the fifteen, and ask him to please come back for the rest. It''s allergy season, so we''re selling a lot of that medicine.
M-Au: Then maybe we should increase the number of bottles in our next order from the distributor.',
    'What does the man notice about some medication?',
    '{"A":"It needs to be refrigerated.","B":"It has expired.","C":"The dosage has changed.","D":"The supply is limited."}'::jsonb,
    'D',
    'Paraphrase: đơn kê 30 ngày nhưng trên kệ chỉ đủ 15 ngày (''only have enough on the shelf for fifteen days'') = ''The supply is limited'' (lượng hàng tồn kho bị hạn chế).',
    'His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.'
  ),
  (
    v_assign_id,
    9,
    3,
    'ETS2022-T1-P3-56-58',
    'ETS 2022 - Test 1 - Q58',
    NULL,
    NULL,
    'M-Au: I have a question about a customer''s prescription—he''s... oh, I''m sorry. I see you''re busy.
W-Am: I don''t have much to do.
M-Au: His doctor prescribed a 30-day supply of this allergy medication, but I noticed we only have enough on the shelf for fifteen days.
W-Am: Our weekly delivery arrives early tomorrow morning. Go ahead and give him the fifteen, and ask him to please come back for the rest. It''s allergy season, so we''re selling a lot of that medicine.
M-Au: Then maybe we should increase the number of bottles in our next order from the distributor.',
    'What does the man suggest doing in the future?',
    '{"A":"Installing some shelves","B":"Confirming with a doctor","C":"Increasing an order amount","D":"Recommending a different medication"}'::jsonb,
    'C',
    'Paraphrase ở câu cuối băng: ''increase the number of bottles in our next order'' = ''Increasing an order amount'' (tăng số lượng đặt hàng).',
    'Then maybe we should increase the number of bottles in our next order from the distributor.'
  );
end $$;

notify pgrst, 'reload schema';
