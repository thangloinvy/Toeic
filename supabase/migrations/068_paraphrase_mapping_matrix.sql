-- 068_paraphrase_mapping_matrix.sql: baseline and hardened policies (do not replay legacy 020).
-- Kho Bản đồ Paraphrase chung (Mapping Matrix) & Lịch ôn SRS cá nhân cho Học sinh

-- ====================================================================
-- 1. BẢNG THƯ VIỆN BẢN ĐỒ PARAPHRASE CHUNG
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.paraphrase_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid,
  track text NOT NULL DEFAULT 'all', -- 'toeic' | 'ielts' | 'all'
  purpose_mode text NOT NULL DEFAULT 'receptive_decode', -- 'receptive_decode' | 'productive_upgrade'
  transformation_type text NOT NULL DEFAULT 'synonym',
  -- 'synonym' | 'word_form_structure' | 'general_specific' | 'antonym_negation' | 'indirect_implication' | 'collocation_upgrade'
  topic_tag text NOT NULL DEFAULT 'Tổng hợp',
  concept_group text, -- Nhóm ý niệm gốc (VD: 'Tăng / Giảm', 'Trì hoãn', 'Nguyên nhân - Kết quả')
  source_phrase text NOT NULL,
  target_phrase text NOT NULL,
  source_context_sentence text, -- Hỗ trợ cú pháp tô màu ánh xạ [1: cụm từ]
  target_context_sentence text, -- Hỗ trợ cú pháp tô màu ánh xạ [1: cụm từ]
  alignment_pairs jsonb NOT NULL DEFAULT '[]'::jsonb,
  grammar_frame_note text,      -- Khung lắp ghép câu (VD: pose + [Adj] + challenges + to + [N])
  register_note text,           -- Sắc thái (VD: 'Academic / Formal', 'Business', 'Spoken')
  distractor_trap_note text,    -- Ghi chú bẫy trong đề thi (bẫy lặp từ, ngược nghĩa...)
  distractor_phrases jsonb NOT NULL DEFAULT '[]'::jsonb, -- Các cụm nhiễu đưa vào bài Nối cặp 60s
  accepted_alternatives jsonb NOT NULL DEFAULT '[]'::jsonb, -- Các cụm đồng nghĩa chấp nhận khi gõ Cloze
  source_module text NOT NULL DEFAULT 'manual', -- 'error_bank' | 'submission' | 'extensive_reading' | 'writing' | 'speaking' | 'manual'
  source_question_id uuid,
  source_exam_ref text,         -- VD: 'ETS 2022 T1 · Part 7 Q154'
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_paraphrase_mappings_filters
  ON public.paraphrase_mappings(track, purpose_mode, transformation_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_paraphrase_mappings_concept
  ON public.paraphrase_mappings(concept_group)
  WHERE concept_group IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_paraphrase_mappings_question
  ON public.paraphrase_mappings(source_question_id)
  WHERE source_question_id IS NOT NULL;

-- ====================================================================
-- 2. BẢNG TIẾN ĐỘ ÔN NGẮT QUÃNG (SRS) CÁ NHÂN CỦA HỌC SINH
-- ====================================================================
CREATE TABLE IF NOT EXISTS public.student_paraphrase_srs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  mapping_id uuid NOT NULL REFERENCES public.paraphrase_mappings(id) ON DELETE CASCADE,
  srs_stage integer NOT NULL DEFAULT 0,
  ease_factor numeric(4,2) NOT NULL DEFAULT 2.50,
  interval_days integer NOT NULL DEFAULT 1,
  consecutive_correct integer NOT NULL DEFAULT 0,
  wrong_attempts integer NOT NULL DEFAULT 0,
  last_typed_direction text NOT NULL DEFAULT 'source_to_target',
  next_review_at timestamptz NOT NULL DEFAULT now(),
  last_practiced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_student_paraphrase_srs UNIQUE (student_id, mapping_id)
);

CREATE INDEX IF NOT EXISTS idx_student_paraphrase_srs_due
  ON public.student_paraphrase_srs(student_id, next_review_at ASC);

-- Trigger tự động cập nhật updated_at trên paraphrase_mappings
CREATE OR REPLACE FUNCTION public.trg_fn_paraphrase_mappings_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS trg_paraphrase_mappings_updated_at ON public.paraphrase_mappings;
CREATE TRIGGER trg_paraphrase_mappings_updated_at
BEFORE UPDATE ON public.paraphrase_mappings
FOR EACH ROW
EXECUTE FUNCTION public.trg_fn_paraphrase_mappings_updated_at();

-- Remove grants and policies from the manually applied draft if present.
alter table public.paraphrase_mappings enable row level security;
alter table public.student_paraphrase_srs enable row level security;
drop policy if exists "paraphrase_mappings_read_all_020" on public.paraphrase_mappings;
drop policy if exists "paraphrase_mappings_teacher_write_020" on public.paraphrase_mappings;
drop policy if exists "student_paraphrase_srs_access_020" on public.student_paraphrase_srs;
revoke all on public.paraphrase_mappings, public.student_paraphrase_srs
  from public, anon, authenticated;
grant select on public.paraphrase_mappings, public.student_paraphrase_srs to anon, authenticated;
grant insert, update, delete on public.paraphrase_mappings to authenticated;
grant all on public.paraphrase_mappings, public.student_paraphrase_srs to service_role;

-- The teacher helper is not executable by anonymous PIN sessions.
drop policy if exists paraphrase_read_pin on public.paraphrase_mappings;
create policy paraphrase_read_pin on public.paraphrase_mappings
  for select to anon
  using ((select public.current_student_id()) is not null);

drop policy if exists paraphrase_read_authenticated on public.paraphrase_mappings;
create policy paraphrase_read_authenticated on public.paraphrase_mappings
  for select to authenticated
  using ((select public.current_student_id()) is not null
      or (select public.is_approved_teacher(auth.uid())));

drop policy if exists paraphrase_teacher_write on public.paraphrase_mappings;
create policy paraphrase_teacher_write on public.paraphrase_mappings
  for all to authenticated
  using (teacher_id = (select auth.uid()) and (select public.is_approved_teacher(auth.uid())))
  with check (teacher_id = (select auth.uid()) and (select public.is_approved_teacher(auth.uid())));

drop policy if exists paraphrase_srs_read_owner on public.student_paraphrase_srs;
create policy paraphrase_srs_read_owner on public.student_paraphrase_srs
  for select to anon, authenticated
  using (student_id = (select public.current_student_id()));

create or replace function public.set_paraphrase_srs_pin(p_student_id uuid, p_mapping_id uuid, p_pinned boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := public.resolve_authorized_student_id(p_student_id, null);
begin
  if p_mapping_id is null or p_pinned is null then
    raise exception using errcode='22023', message='Invalid mapping or pin state';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_student::text || ':' || p_mapping_id::text, 0));
  if p_pinned then
    insert into public.student_paraphrase_srs(student_id, mapping_id)
    values (v_student, p_mapping_id) on conflict (student_id,mapping_id) do nothing;
  else
    delete from public.student_paraphrase_srs where student_id=v_student and mapping_id=p_mapping_id;
  end if;
end;
$$;

create or replace function public.record_paraphrase_srs_review(
  p_student_id uuid, p_mapping_id uuid, p_grade text, p_hints_used integer default 0,
  p_direction text default 'source_to_target'
)
returns public.student_paraphrase_srs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := public.resolve_authorized_student_id(p_student_id, null);
  v_row public.student_paraphrase_srs;
  v_grade text := lower(trim(p_grade));
  v_now timestamptz := now();
begin
  if p_mapping_id is null or v_grade is null or v_grade not in ('again','hard','good','easy')
     or p_hints_used is null or p_hints_used not between 0 and 2
     or p_direction is null or p_direction not in ('source_to_target','target_to_source') then
    raise exception using errcode='22023', message='Invalid paraphrase review';
  end if;
  if p_hints_used > 0 and v_grade in ('good','easy') then v_grade := 'hard'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_student::text || ':' || p_mapping_id::text, 0));
  insert into public.student_paraphrase_srs(student_id, mapping_id) values (v_student,p_mapping_id)
    on conflict(student_id,mapping_id) do nothing;
  select * into strict v_row from public.student_paraphrase_srs
    where student_id=v_student and mapping_id=p_mapping_id for update;
  v_row.consecutive_correct := case when v_grade='again' then 0 else v_row.consecutive_correct+1 end;
  if v_grade='again' then
    v_row.srs_stage := 0;
    v_row.wrong_attempts := v_row.wrong_attempts+1;
    v_row.ease_factor := greatest(1.3,v_row.ease_factor-0.2);
    v_row.interval_days := 1;
  elsif v_grade='hard' then
    v_row.srs_stage := greatest(1,v_row.srs_stage);
    v_row.ease_factor := greatest(1.3,v_row.ease_factor-0.15);
    v_row.interval_days := least(3650,greatest(2,round(v_row.interval_days*1.2)::int));
  elsif v_grade='easy' then
    v_row.srs_stage := v_row.srs_stage+1;
    v_row.ease_factor := least(3,v_row.ease_factor+0.15);
    v_row.interval_days := case when v_row.srs_stage=1 then 4 else least(3650,greatest(5,round(v_row.interval_days*v_row.ease_factor*1.3)::int)) end;
  else
    v_row.srs_stage := v_row.srs_stage+1;
    v_row.interval_days := case when v_row.srs_stage=1 then 1 when v_row.srs_stage=2 then 3 else least(3650,greatest(4,round(v_row.interval_days*v_row.ease_factor)::int)) end;
  end if;
  update public.student_paraphrase_srs
    set srs_stage=v_row.srs_stage,ease_factor=v_row.ease_factor,interval_days=v_row.interval_days,
        consecutive_correct=v_row.consecutive_correct,wrong_attempts=v_row.wrong_attempts,
        last_typed_direction=p_direction,last_practiced_at=v_now,
        next_review_at=v_now+(case when v_grade='again' then interval '12 hours' else make_interval(days=>v_row.interval_days) end)
    where id=v_row.id returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.set_paraphrase_srs_pin(uuid,uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function public.record_paraphrase_srs_review(uuid,uuid,text,integer,text) from public,anon,authenticated,service_role;
grant execute on function public.set_paraphrase_srs_pin(uuid,uuid,boolean) to anon,authenticated;
grant execute on function public.record_paraphrase_srs_review(uuid,uuid,text,integer,text) to anon,authenticated;
