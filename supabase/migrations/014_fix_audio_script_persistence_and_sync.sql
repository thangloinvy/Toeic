-- ============================================================================
-- Migration 014: Fix Audio Script RLS Persistence & Cross-Workspace Code Sync
-- Sửa lỗi Supabase âm thầm cập nhật 0 dòng khi lưu audio_script do thiếu
-- RLS FOR UPDATE trên public.questions và bổ sung đồng bộ chéo theo mã câu.
-- ============================================================================

-- 1. Bảo đảm cột audio_script tồn tại trên cả questions và error_bank
alter table if exists public.questions
  add column if not exists audio_script text;

alter table if exists public.error_bank
  add column if not exists audio_script text;

-- 2. Cấp quyền schema & bảng rõ ràng (tránh permission denied / 0-row silent fail)
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.questions to authenticated, service_role;
grant select, insert, update, delete on table public.error_bank to authenticated, service_role;

-- 3. Bật RLS & tạo đầy đủ 4 policy CRUD cho chủ sở hữu (teacher_id = auth.uid())
alter table public.questions enable row level security;

drop policy if exists "teacher_select_own_questions" on public.questions;
create policy "teacher_select_own_questions"
  on public.questions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.assignments a
      where a.id = questions.assignment_id
        and a.teacher_id = auth.uid()
    )
  );

drop policy if exists "teacher_insert_own_questions" on public.questions;
create policy "teacher_insert_own_questions"
  on public.questions
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.assignments a
      where a.id = questions.assignment_id
        and a.teacher_id = auth.uid()
    )
  );

drop policy if exists "teacher_update_own_questions" on public.questions;
create policy "teacher_update_own_questions"
  on public.questions
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.assignments a
      where a.id = questions.assignment_id
        and a.teacher_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.assignments a
      where a.id = questions.assignment_id
        and a.teacher_id = auth.uid()
    )
  );

drop policy if exists "teacher_delete_own_questions" on public.questions;
create policy "teacher_delete_own_questions"
  on public.questions
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.assignments a
      where a.id = questions.assignment_id
        and a.teacher_id = auth.uid()
    )
  );

-- 4. Hàm chuẩn hóa mã câu hỏi (VD: "ETS 2022 - Test 1 - Q07" | "2022-T1-Q7" -> "2022-t1-q7")
create or replace function public.normalize_question_code(p_text text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v_clean text;
  v_m text[];
  v_year text;
  v_test text;
  v_q text;
  v_q2 text;
begin
  v_clean := coalesce(trim(p_text), '');
  if v_clean = '' then
    return null;
  end if;

  -- Khớp dạng đầy đủ: ETS 2022 - Test 1 - Q07, 2022-T1-Q7, 2022_T1_32-34
  v_m := regexp_match(
    v_clean,
    '(?:ets[\s_-]*)?(202\d)[\s_.\-/–—]+(?:test|t)[\s_.\-/]*0?(\d{1,2})[\s_.\-/–—]+(?:q|question|câu)?[\s_.\-]*0?(\d{1,3})(?:[-–—]0?(\d{1,3}))?',
    'i'
  );
  if v_m is not null then
    v_year := v_m[1];
    v_test := coalesce(nullif(ltrim(v_m[2], '0'), ''), '0');
    v_q := coalesce(nullif(ltrim(v_m[3], '0'), ''), '0');
    if v_m[4] is not null and v_m[4] <> '' then
      v_q2 := coalesce(nullif(ltrim(v_m[4], '0'), ''), '0');
      return lower(v_year || '-t' || v_test || '-q' || v_q || '-' || v_q2);
    end if;
    return lower(v_year || '-t' || v_test || '-q' || v_q);
  end if;

  -- Khớp dạng rút gọn không năm: Test 1 - Q7 hoặc t1-q7
  v_m := regexp_match(
    v_clean,
    '(?:test|t)[\s_.\-/]*0?(\d{1,2})[\s_.\-/–—]+(?:q|question|câu)?[\s_.\-]*0?(\d{1,3})(?:[-–—]0?(\d{1,3}))?',
    'i'
  );
  if v_m is not null then
    v_test := coalesce(nullif(ltrim(v_m[1], '0'), ''), '0');
    v_q := coalesce(nullif(ltrim(v_m[2], '0'), ''), '0');
    if v_m[3] is not null and v_m[3] <> '' then
      v_q2 := coalesce(nullif(ltrim(v_m[3], '0'), ''), '0');
      return lower('t' || v_test || '-q' || v_q || '-' || v_q2);
    end if;
    return lower('t' || v_test || '-q' || v_q);
  end if;

  return null;
end;
$$;

-- 5. RPC 1: Lưu audio_script bền vững & tự động đồng bộ toàn bộ bản sao cùng mã câu thuộc giáo viên
create or replace function public.save_and_sync_question_audio_script(
  p_question_id uuid,
  p_audio_script text,
  p_question_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_teacher_id uuid;
  v_source_label text;
  v_question_text text;
  v_clean text := nullif(trim(coalesce(p_audio_script, '')), '');
  v_norm_code text;
  v_updated_q int := 0;
  v_updated_extra_q int := 0;
  v_updated_eb int := 0;
  v_synced_ids uuid[] := '{}';
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập tài khoản Giáo viên hợp lệ.';
  end if;

  select a.teacher_id, q.source_label, q.question_text
    into v_teacher_id, v_source_label, v_question_text
  from public.questions q
  join public.assignments a on a.id = q.assignment_id
  where q.id = p_question_id;

  if v_teacher_id is null then
    raise exception 'Không tìm thấy câu hỏi cần cập nhật Audio Script.';
  end if;

  if v_teacher_id <> v_uid then
    raise exception 'Bạn không có quyền chỉnh sửa Audio Script của câu hỏi này.';
  end if;

  -- Cập nhật trực tiếp câu hỏi gốc
  update public.questions
  set audio_script = v_clean
  where id = p_question_id;
  get diagnostics v_updated_q = row_count;
  v_synced_ids := array[p_question_id];

  v_norm_code := coalesce(
    public.normalize_question_code(p_question_code),
    public.normalize_question_code(v_source_label),
    public.normalize_question_code(v_question_text)
  );

  -- Đồng bộ tự động sang mọi bản sao cùng mã câu trong toàn bộ Kho đề & Bài tập của giáo viên
  if v_norm_code is not null then
    with synced as (
      update public.questions q
      set audio_script = v_clean
      from public.assignments a
      where q.assignment_id = a.id
        and a.teacher_id = v_teacher_id
        and q.id <> p_question_id
        and (
          public.normalize_question_code(q.source_label) = v_norm_code
          or public.normalize_question_code(q.question_text) = v_norm_code
        )
      returning q.id
    )
    select count(*)::int, coalesce(array_agg(id), '{}')
      into v_updated_extra_q, v_synced_ids
    from synced;

    v_synced_ids := array_cat(array[p_question_id], coalesce(v_synced_ids, '{}'));
  end if;

  -- Đồng bộ sang Kho Câu yếu (error_bank) thuộc học sinh của giáo viên
  update public.error_bank eb
  set audio_script = v_clean
  where exists (
    select 1
    from public.students s
    where s.id = eb.student_id
      and s.teacher_id = v_teacher_id
  )
  and (
    eb.question_id = p_question_id
    or eb.question_id = any(v_synced_ids)
    or (
      v_norm_code is not null
      and (
        public.normalize_question_code(eb.source_label) = v_norm_code
        or public.normalize_question_code(eb.question_text) = v_norm_code
      )
    )
  );
  get diagnostics v_updated_eb = row_count;

  return jsonb_build_object(
    'updated_count', v_updated_q + coalesce(v_updated_extra_q, 0),
    'synced_question_ids', to_jsonb(v_synced_ids),
    'synced_error_bank_count', v_updated_eb,
    'canonical_code', v_norm_code,
    'audio_script', v_clean
  );
end;
$$;

-- 6. RPC 2: Đồng bộ hàng loạt Audio Script theo mã câu / số câu cho toàn Workspace của giáo viên
create or replace function public.bulk_sync_audio_scripts_by_code(
  p_scripts jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_item jsonb;
  v_raw_code text;
  v_norm_code text;
  v_q_num text;
  v_qid uuid;
  v_script text;
  v_total_q int := 0;
  v_total_eb int := 0;
  v_row_q int := 0;
  v_row_eb int := 0;
  v_codes text[] := '{}';
  v_synced_map jsonb := '{}'::jsonb;
  v_rec record;
begin
  if v_uid is null then
    raise exception 'Chưa đăng nhập tài khoản Giáo viên hợp lệ.';
  end if;

  if p_scripts is null or jsonb_typeof(p_scripts) <> 'array' then
    return jsonb_build_object(
      'updated_questions', 0,
      'updated_error_bank', 0,
      'processed_codes', '[]'::jsonb,
      'synced_by_question_id', '{}'::jsonb
    );
  end if;

  for v_item in select * from jsonb_array_elements(p_scripts)
  loop
    v_raw_code := trim(coalesce(v_item->>'code', ''));
    v_script := nullif(trim(coalesce(v_item->>'audio_script', '')), '');
    v_qid := null;
    begin
      if coalesce(v_item->>'question_id', '') <> '' then
        v_qid := (v_item->>'question_id')::uuid;
      end if;
    exception when others then
      v_qid := null;
    end;

    continue when v_script is null;

    v_norm_code := public.normalize_question_code(v_raw_code);
    v_q_num := nullif(ltrim(regexp_replace(v_raw_code, '[^0-9\-]', '', 'g'), '0'), '');

    if v_qid is not null then
      update public.questions q
      set audio_script = v_script
      from public.assignments a
      where q.id = v_qid
        and q.assignment_id = a.id
        and a.teacher_id = v_uid;
      get diagnostics v_row_q = row_count;
      v_total_q := v_total_q + v_row_q;
      if v_row_q > 0 then
        v_synced_map := jsonb_set(v_synced_map, array[v_qid::text], to_jsonb(v_script), true);
      end if;
    end if;

    if v_norm_code is not null then
      for v_rec in
        update public.questions q
        set audio_script = v_script
        from public.assignments a
        where q.assignment_id = a.id
          and a.teacher_id = v_uid
          and (
            public.normalize_question_code(q.source_label) = v_norm_code
            or public.normalize_question_code(q.question_text) = v_norm_code
          )
        returning q.id
      loop
        v_total_q := v_total_q + 1;
        v_synced_map := jsonb_set(v_synced_map, array[v_rec.id::text], to_jsonb(v_script), true);
      end loop;

      update public.error_bank eb
      set audio_script = v_script
      where exists (
        select 1
        from public.students s
        where s.id = eb.student_id
          and s.teacher_id = v_uid
      )
      and (
        eb.question_id = v_qid
        or public.normalize_question_code(eb.source_label) = v_norm_code
        or public.normalize_question_code(eb.question_text) = v_norm_code
      );
      get diagnostics v_row_eb = row_count;
      v_total_eb := v_total_eb + v_row_eb;
      v_codes := array_append(v_codes, v_norm_code);
    elsif v_qid is not null then
      update public.error_bank eb
      set audio_script = v_script
      where eb.question_id = v_qid
        and exists (
          select 1
          from public.students s
          where s.id = eb.student_id
            and s.teacher_id = v_uid
        );
      get diagnostics v_row_eb = row_count;
      v_total_eb := v_total_eb + v_row_eb;
      if v_q_num is not null then
        v_codes := array_append(v_codes, 'q' || v_q_num);
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'updated_questions', v_total_q,
    'updated_error_bank', v_total_eb,
    'processed_codes', to_jsonb(v_codes),
    'synced_by_question_id', v_synced_map
  );
end;
$$;

grant execute on function public.normalize_question_code(text) to authenticated, service_role;
grant execute on function public.save_and_sync_question_audio_script(uuid, text, text) to authenticated, service_role;
grant execute on function public.bulk_sync_audio_scripts_by_code(jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
