-- ============================================================================
-- Migration 056: Mở khóa đầy đủ 4 trò chơi Vocab Arcade cho tài khoản Demo PIN 5678
-- Idempotent 100% | Không sửa pin_code (tránh revoke student_sessions đang hoạt động).
-- ============================================================================

do $$
declare
  v_student record;
  v_approved_count integer;
begin
  for v_student in
    select id, teacher_id
    from public.students
    where trim(upper(pin_code)) = '5678'
  loop
    update public.students
    set
      is_test_student = true,
      is_demo_account = true
    where id = v_student.id
      and (
        coalesce(is_test_student, false) = false
        or coalesce(is_demo_account, false) = false
      );

    select count(*)
    into v_approved_count
    from public.vocab_cards vc
    where vc.student_id = v_student.id
      and coalesce(vc.status, 'approved') = 'approved';

    if v_approved_count < 8 then
      insert into public.vocab_cards (
        teacher_id,
        student_id,
        word,
        part_of_speech,
        common_trap_meaning,
        toeic_meaning,
        example_sentence,
        source_label,
        cohort,
        status,
        requested_by,
        next_review_at,
        mastery_level
      )
      select
        v_student.teacher_id,
        v_student.id,
        v_seed.word,
        v_seed.part_of_speech,
        v_seed.common_trap_meaning,
        v_seed.toeic_meaning,
        v_seed.example_sentence,
        'Demo Arcade Pack',
        'recent',
        'approved',
        'teacher',
        now(),
        1
      from (
        values
          ('budget', 'n', 'túi đựng', 'ngân sách, dự toán', 'The finance team reviewed the annual budget before approving the new software.'),
          ('agenda', 'n', 'lịch trình cá nhân', 'chương trình nghị sự (cuộc họp)', 'Please send the meeting agenda to all department heads before noon.'),
          ('deadline', 'n', 'đường ranh giới', 'hạn chót nộp việc', 'We must submit the client report before the Friday deadline.'),
          ('proposal', 'n', 'lời cầu hôn', 'bản đề xuất dự án', 'The board unanimously approved our marketing proposal for the third quarter.'),
          ('contract', 'n', 'co rút lại', 'hợp đồng', 'Both companies signed a two-year service contract yesterday.'),
          ('schedule', 'n', 'sổ ghi chú', 'lịch trình, thời gian biểu', 'Our production schedule was adjusted to meet the unexpected surge in orders.'),
          ('inventory', 'n', 'sự phát minh', 'hàng tồn kho, bảng kiểm kê', 'The warehouse manager conducts a complete inventory check every Friday.'),
          ('negotiate', 'v', 'từ chối giao dịch', 'đàm phán, thương lượng', 'Our procurement lead will negotiate better shipping rates with the supplier.'),
          ('conference', 'n', 'sự tự tin', 'hội nghị, hội thảo', 'More than three hundred engineers attended the annual technology conference.'),
          ('reimbursement', 'n', 'tiền phạt chậm nộp', 'khoản hoàn trả chi phí công tác', 'Keep your hotel receipts to request a travel reimbursement from accounting.'),
          ('accommodation', 'n', 'sự khen ngợi', 'chỗ ở, phòng lưu trú', 'The HR office arranged hotel accommodation for all visiting trainers.'),
          ('set up', 'phr v', 'ngồi xuống', 'thiết lập, sắp đặt, bố trí', 'The technicians arrived early to set up the projector in the main auditorium.')
      ) as v_seed(word, part_of_speech, common_trap_meaning, toeic_meaning, example_sentence)
      where not exists (
        select 1
        from public.vocab_cards vc
        where vc.student_id = v_student.id
          and lower(trim(vc.word)) = lower(v_seed.word)
      );
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
