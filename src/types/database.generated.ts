// BOOTSTRAP_PENDING_DOCKER_SYNC
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "approved_teachers": {
                  Row: {
                    "approved_at": string,"note": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_at"?: string,"note"?: string,"teacher_id": string
                  }
                  Update: {
                    "approved_at"?: string,"note"?: string,"teacher_id"?: string
                  }
                  Relationships: []
                },"audition_avatars": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"model_url": string,"name": string,"price_coins": number,"storage_path": string | null,"subtitle": string,"teacher_id": string,"theme_color": string,"tier": string,"unlocked_student_ids": string[],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"model_url": string,"name": string,"price_coins"?: number,"storage_path"?: string | null,"subtitle"?: string,"teacher_id": string,"theme_color"?: string,"tier"?: string,"unlocked_student_ids"?: string[],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"model_url"?: string,"name"?: string,"price_coins"?: number,"storage_path"?: string | null,"subtitle"?: string,"teacher_id"?: string,"theme_color"?: string,"tier"?: string,"unlocked_student_ids"?: string[],"updated_at"?: string
                  }
                  Relationships: []
                },"audition_dance_clips": {
                  Row: {
                    "clip_url": string,"created_at": string,"id": string,"is_active": boolean,"slot": string,"storage_path": string | null,"teacher_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clip_url": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"slot": string,"storage_path"?: string | null,"teacher_id": string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "clip_url"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"slot"?: string,"storage_path"?: string | null,"teacher_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },"audition_songs": {
                  Row: {
                    "accent_hex": string,"artist": string,"audio_url": string,"bpm": number,"created_at": string,"first_beat_offset_ms": number,"id": string,"is_active": boolean,"play_end_sec": number | null,"preview_start_sec": number,"secondary_hex": string,"storage_path": string | null,"target_student_ids": string[],"teacher_id": string,"title": string,"updated_at": string,"vibe": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accent_hex"?: string,"artist"?: string,"audio_url"?: string,"bpm"?: number,"created_at"?: string,"first_beat_offset_ms"?: number,"id"?: string,"is_active"?: boolean,"play_end_sec"?: number | null,"preview_start_sec"?: number,"secondary_hex"?: string,"storage_path"?: string | null,"target_student_ids"?: string[],"teacher_id": string,"title": string,"updated_at"?: string,"vibe"?: string
                  }
                  Update: {
                    "accent_hex"?: string,"artist"?: string,"audio_url"?: string,"bpm"?: number,"created_at"?: string,"first_beat_offset_ms"?: number,"id"?: string,"is_active"?: boolean,"play_end_sec"?: number | null,"preview_start_sec"?: number,"secondary_hex"?: string,"storage_path"?: string | null,"target_student_ids"?: string[],"teacher_id"?: string,"title"?: string,"updated_at"?: string,"vibe"?: string
                  }
                  Relationships: []
                },"audition_word_attempts": {
                  Row: {
                    "attempts_count": number,"avg_timing_offset_ms": number | null,"bad_count": number,"chunk_errors": NonNullable<Json>,"chunk_kinds": string[],"cool_count": number,"created_at": string,"great_count": number,"id": string,"mastery_bucket": string,"miss_count": number,"perfect_count": number,"session_id": string,"student_id": string,"teacher_id": string,"word": string,"word_key": string,"wrong_key_count": number,"wrong_keys": string[]
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts_count"?: number,"avg_timing_offset_ms"?: number | null,"bad_count"?: number,"chunk_errors"?: NonNullable<Json>,"chunk_kinds"?: string[],"cool_count"?: number,"created_at"?: string,"great_count"?: number,"id"?: string,"mastery_bucket"?: string,"miss_count"?: number,"perfect_count"?: number,"session_id": string,"student_id": string,"teacher_id": string,"word": string,"word_key": string,"wrong_key_count"?: number,"wrong_keys"?: string[]
                  }
                  Update: {
                    "attempts_count"?: number,"avg_timing_offset_ms"?: number | null,"bad_count"?: number,"chunk_errors"?: NonNullable<Json>,"chunk_kinds"?: string[],"cool_count"?: number,"created_at"?: string,"great_count"?: number,"id"?: string,"mastery_bucket"?: string,"miss_count"?: number,"perfect_count"?: number,"session_id"?: string,"student_id"?: string,"teacher_id"?: string,"word"?: string,"word_key"?: string,"wrong_key_count"?: number,"wrong_keys"?: string[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "audition_word_attempts_session_id_fkey"
      columns: ["session_id"]
isOneToOne: false
      referencedRelation: "vocab_game_sessions"
      referencedColumns: ["id"]
    },
                    {
      foreignKeyName: "audition_word_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"student_daily_sessions": {
                  Row: {
                    "budget_minutes": number,"completed_today_total": number,"date_key": string,"finished_at": string | null,"id": string,"is_all_clear": boolean,"payload": NonNullable<Json>,"remaining_today_total": number,"started_at": string | null,"streak_days": number,"student_id": string,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_minutes"?: number,"completed_today_total"?: number,"date_key": string,"finished_at"?: string | null,"id"?: string,"is_all_clear"?: boolean,"payload"?: NonNullable<Json>,"remaining_today_total"?: number,"started_at"?: string | null,"streak_days"?: number,"student_id": string,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "budget_minutes"?: number,"completed_today_total"?: number,"date_key"?: string,"finished_at"?: string | null,"id"?: string,"is_all_clear"?: boolean,"payload"?: NonNullable<Json>,"remaining_today_total"?: number,"started_at"?: string | null,"streak_days"?: number,"student_id"?: string,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },"student_login_links": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"last_used_at": string | null,"revoked_at": string | null,"student_id": string,"teacher_id": string,"token_hash": string,"use_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"last_used_at"?: string | null,"revoked_at"?: string | null,"student_id": string,"teacher_id": string,"token_hash": string,"use_count"?: number
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"last_used_at"?: string | null,"revoked_at"?: string | null,"student_id"?: string,"teacher_id"?: string,"token_hash"?: string,"use_count"?: number
                  }
                  Relationships: []
                },"ai_usage_logs": {
                  Row: {
                    "action": string,"completion_tokens": number,"created_at": string,"error_code": string | null,"id": string,"latency_ms": number,"metadata": NonNullable<Json>,"model": string,"prompt_tokens": number,"provider": string,"status": string,"teacher_id": string,"total_tokens": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"completion_tokens"?: number,"created_at"?: string,"error_code"?: string | null,"id"?: string,"latency_ms"?: number,"metadata"?: NonNullable<Json>,"model"?: string,"prompt_tokens"?: number,"provider"?: string,"status"?: string,"teacher_id": string,"total_tokens"?: number
                  }
                  Update: {
                    "action"?: string,"completion_tokens"?: number,"created_at"?: string,"error_code"?: string | null,"id"?: string,"latency_ms"?: number,"metadata"?: NonNullable<Json>,"model"?: string,"prompt_tokens"?: number,"provider"?: string,"status"?: string,"teacher_id"?: string,"total_tokens"?: number
                  }
                  Relationships: [
                    
                  ]
                },"assignment_folders": {
                  Row: {
                    "color": string,"created_at": string,"id": string,"name": string,"parent_id": string | null,"sort_order": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name": string,"parent_id"?: string | null,"sort_order"?: number,"teacher_id"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"id"?: string,"name"?: string,"parent_id"?: string | null,"sort_order"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assignment_folders_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "assignment_folders"
      referencedColumns: ["id"]
    }
                  ]
                },"assignments": {
                  Row: {
                    "wave_only": boolean,
                    "allow_student_toggle_mask": boolean,"assigned_student_ids": NonNullable<Json>,"code": string,"created_at": string,"due_at": string | null,"folder_id": string | null,"id": string,"is_template": boolean,"listening_mask_mode": string,"max_audio_replays": number | null,"module_type": string,"pre_read_seconds": number | null,"show_result_immediately": boolean,"source_template_id": string | null,"status": string,"student_id": string | null,"tags": (string)[],"target_class_ids": NonNullable<Json>,"teacher_id": string,"time_limit_minutes": number,"title": string,"track": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "wave_only"?: boolean,
                    "allow_student_toggle_mask"?: boolean,"assigned_student_ids"?: NonNullable<Json>,"code": string,"created_at"?: string,"due_at"?: string | null,"folder_id"?: string | null,"id"?: string,"is_template"?: boolean,"listening_mask_mode"?: string,"max_audio_replays"?: number | null,"module_type"?: string,"pre_read_seconds"?: number | null,"show_result_immediately"?: boolean,"source_template_id"?: string | null,"status"?: string,"student_id"?: string | null,"tags"?: (string)[],"target_class_ids"?: NonNullable<Json>,"teacher_id"?: string,"time_limit_minutes"?: number,"title": string,"track"?: string,"type": string
                  }
                  Update: {
                    "wave_only"?: boolean,
                    "allow_student_toggle_mask"?: boolean,"assigned_student_ids"?: NonNullable<Json>,"code"?: string,"created_at"?: string,"due_at"?: string | null,"folder_id"?: string | null,"id"?: string,"is_template"?: boolean,"listening_mask_mode"?: string,"max_audio_replays"?: number | null,"module_type"?: string,"pre_read_seconds"?: number | null,"show_result_immediately"?: boolean,"source_template_id"?: string | null,"status"?: string,"student_id"?: string | null,"tags"?: (string)[],"target_class_ids"?: NonNullable<Json>,"teacher_id"?: string,"time_limit_minutes"?: number,"title"?: string,"track"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assignments_folder_id_fkey"
      columns: ["folder_id"]
isOneToOne: false
      referencedRelation: "assignment_folders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assignments_source_template_id_fkey"
      columns: ["source_template_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assignments_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"content_distributions": {
                  Row: {
                    "exam_rules": Json | null,
                    "assigned_student_ids": (string)[],"created_at": string,"due_at": string | null,"excluded_student_ids": (string)[],"id": string,"label": string,"notes": string | null,"publish_at": string | null,"source_id": string,"source_kind": string,"status": string,"target_class_ids": (string)[],"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "exam_rules"?: Json | null,
                    "assigned_student_ids"?: (string)[],"created_at"?: string,"due_at"?: string | null,"excluded_student_ids"?: (string)[],"id"?: string,"label"?: string,"notes"?: string | null,"publish_at"?: string | null,"source_id": string,"source_kind": string,"status"?: string,"target_class_ids"?: (string)[],"teacher_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "exam_rules"?: Json | null,
                    "assigned_student_ids"?: (string)[],"created_at"?: string,"due_at"?: string | null,"excluded_student_ids"?: (string)[],"id"?: string,"label"?: string,"notes"?: string | null,"publish_at"?: string | null,"source_id"?: string,"source_kind"?: string,"status"?: string,"target_class_ids"?: (string)[],"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },"class_members": {
                  Row: {
                    "class_id": string,"id": string,"joined_at": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "class_id": string,"id"?: string,"joined_at"?: string,"student_id": string
                  }
                  Update: {
                    "class_id"?: string,"id"?: string,"joined_at"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "class_members_class_id_fkey"
      columns: ["class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "class_members_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"classes": {
                  Row: {
                    "color": string,"created_at": string,"default_target_label": string | null,"description": string | null,"id": string,"is_archived": boolean,"name": string,"primary_track": string,"schedule_note": string | null,"supported_tracks": (string)[],"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"default_target_label"?: string | null,"description"?: string | null,"id"?: string,"is_archived"?: boolean,"name": string,"primary_track"?: string,"schedule_note"?: string | null,"supported_tracks"?: (string)[],"teacher_id"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"default_target_label"?: string | null,"description"?: string | null,"id"?: string,"is_archived"?: boolean,"name"?: string,"primary_track"?: string,"schedule_note"?: string | null,"supported_tracks"?: (string)[],"teacher_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"error_bank": {
                  Row: {
                    "assignment_id": string | null,"audio_script": string | null,"audio_url": string | null,"auto_confidence": number,"auto_tag_reason": string | null,"auto_tags": NonNullable<Json>,"consecutive_correct_count": number,"correct_option": string,"created_at": string,"diagnostic_evidence": Json | null,"error_tags": (string)[],"evidence_sentence": string | null,"explanation": string,"group_id": string | null,"id": string,"last_is_lucky_guess": boolean | null,"last_review_verified_reason": boolean,"last_selected_option": string | null,"last_time_spent_seconds": number | null,"mastered_at": string | null,"mastery_threshold": number,"options": NonNullable<Json>,"part": number,"passage_text": string | null,"primary_tag": string | null,"question_id": string | null,"question_text": string,"resolved_at": string | null,"review_pass_count": number,"selected_option": string | null,"self_practice_correct_count": number,"source_label": string,"status": string,"student_id": string,"sub_skill": string | null,"tag_source": string,"tag_verified": boolean,"teacher_id": string,"teacher_note": string,"unlock_review_at": string | null,"updated_at": string,"verified_at": string | null,"visual_chunks": NonNullable<Json>,"wrong_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id"?: string | null,"audio_script"?: string | null,"audio_url"?: string | null,"auto_confidence"?: number,"auto_tag_reason"?: string | null,"auto_tags"?: NonNullable<Json>,"consecutive_correct_count"?: number,"correct_option"?: string,"created_at"?: string,"diagnostic_evidence"?: Json | null,"error_tags"?: (string)[],"evidence_sentence"?: string | null,"explanation"?: string,"group_id"?: string | null,"id"?: string,"last_is_lucky_guess"?: boolean | null,"last_review_verified_reason"?: boolean,"last_selected_option"?: string | null,"last_time_spent_seconds"?: number | null,"mastered_at"?: string | null,"mastery_threshold"?: number,"options"?: NonNullable<Json>,"part": number,"passage_text"?: string | null,"primary_tag"?: string | null,"question_id"?: string | null,"question_text"?: string,"resolved_at"?: string | null,"review_pass_count"?: number,"selected_option"?: string | null,"self_practice_correct_count"?: number,"source_label": string,"status"?: string,"student_id": string,"sub_skill"?: string | null,"tag_source"?: string,"tag_verified"?: boolean,"teacher_id"?: string,"teacher_note"?: string,"unlock_review_at"?: string | null,"updated_at"?: string,"verified_at"?: string | null,"visual_chunks"?: NonNullable<Json>,"wrong_count"?: number
                  }
                  Update: {
                    "assignment_id"?: string | null,"audio_script"?: string | null,"audio_url"?: string | null,"auto_confidence"?: number,"auto_tag_reason"?: string | null,"auto_tags"?: NonNullable<Json>,"consecutive_correct_count"?: number,"correct_option"?: string,"created_at"?: string,"diagnostic_evidence"?: Json | null,"error_tags"?: (string)[],"evidence_sentence"?: string | null,"explanation"?: string,"group_id"?: string | null,"id"?: string,"last_is_lucky_guess"?: boolean | null,"last_review_verified_reason"?: boolean,"last_selected_option"?: string | null,"last_time_spent_seconds"?: number | null,"mastered_at"?: string | null,"mastery_threshold"?: number,"options"?: NonNullable<Json>,"part"?: number,"passage_text"?: string | null,"primary_tag"?: string | null,"question_id"?: string | null,"question_text"?: string,"resolved_at"?: string | null,"review_pass_count"?: number,"selected_option"?: string | null,"self_practice_correct_count"?: number,"source_label"?: string,"status"?: string,"student_id"?: string,"sub_skill"?: string | null,"tag_source"?: string,"tag_verified"?: boolean,"teacher_id"?: string,"teacher_note"?: string,"unlock_review_at"?: string | null,"updated_at"?: string,"verified_at"?: string | null,"visual_chunks"?: NonNullable<Json>,"wrong_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "error_bank_assignment_id_fkey"
      columns: ["assignment_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "error_bank_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "error_bank_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"error_interventions": {
                  Row: {
                    "code": string | null,"created_at": string,"error_bank_id": string | null,"id": string,"intervention_type": string,"note": string | null,"question_id": string | null,"student_id": string,"teacher_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string | null,"created_at"?: string,"error_bank_id"?: string | null,"id"?: string,"intervention_type": string,"note"?: string | null,"question_id"?: string | null,"student_id": string,"teacher_id"?: string,"title"?: string
                  }
                  Update: {
                    "code"?: string | null,"created_at"?: string,"error_bank_id"?: string | null,"id"?: string,"intervention_type"?: string,"note"?: string | null,"question_id"?: string | null,"student_id"?: string,"teacher_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "error_interventions_error_bank_id_fkey"
      columns: ["error_bank_id"]
isOneToOne: false
      referencedRelation: "error_bank"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "error_interventions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "error_interventions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"error_redo_tasks": {
                  Row: {
                    "allow_student_toggle_mask": boolean | null,"completed_at": string | null,"created_at": string,"due_at": string | null,"id": string,"items": NonNullable<Json>,"listening_mask_mode": string | null,"require_evidence": boolean,"score_correct": number,"score_total": number,"shuffle_options": boolean,"student_answers": NonNullable<Json>,"student_id": string,"teacher_id": string | null,"teacher_note": string | null,"teacher_reviewed_at": string | null,"title": string,"track": string,"updated_at": string,"workflow_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_student_toggle_mask"?: boolean | null,"completed_at"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"items"?: NonNullable<Json>,"listening_mask_mode"?: string | null,"require_evidence"?: boolean,"score_correct"?: number,"score_total"?: number,"shuffle_options"?: boolean,"student_answers"?: NonNullable<Json>,"student_id": string,"teacher_id"?: string | null,"teacher_note"?: string | null,"teacher_reviewed_at"?: string | null,"title": string,"track"?: string,"updated_at"?: string,"workflow_status"?: string
                  }
                  Update: {
                    "allow_student_toggle_mask"?: boolean | null,"completed_at"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"items"?: NonNullable<Json>,"listening_mask_mode"?: string | null,"require_evidence"?: boolean,"score_correct"?: number,"score_total"?: number,"shuffle_options"?: boolean,"student_answers"?: NonNullable<Json>,"student_id"?: string,"teacher_id"?: string | null,"teacher_note"?: string | null,"teacher_reviewed_at"?: string | null,"title"?: string,"track"?: string,"updated_at"?: string,"workflow_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "error_redo_tasks_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"listening_redo_submissions": {
                  Row: {
                    "completed_count": number,"id": string,"item_progress": NonNullable<Json>,"redo_task_id": string,"student_id": string,"submitted_at": string | null,"teacher_reviewed_at": string | null,"total_count": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_count"?: number,"id"?: string,"item_progress"?: NonNullable<Json>,"redo_task_id": string,"student_id": string,"submitted_at"?: string | null,"teacher_reviewed_at"?: string | null,"total_count"?: number,"updated_at"?: string
                  }
                  Update: {
                    "completed_count"?: number,"id"?: string,"item_progress"?: NonNullable<Json>,"redo_task_id"?: string,"student_id"?: string,"submitted_at"?: string | null,"teacher_reviewed_at"?: string | null,"total_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "listening_redo_submissions_redo_task_id_fkey"
      columns: ["redo_task_id"]
isOneToOne: true
      referencedRelation: "listening_redo_tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "listening_redo_submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"listening_redo_tasks": {
                  Row: {
                    "allow_student_toggle_mask": boolean | null,"completed_at": string | null,"created_at": string,"due_at": string | null,"id": string,"items": NonNullable<Json>,"listening_mask_mode": string | null,"max_hint_ratio": number,"source_assignment_id": string | null,"source_submission_id": string | null,"student_id": string,"teacher_id": string | null,"teacher_note": string | null,"title": string,"track": string,"workflow_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_student_toggle_mask"?: boolean | null,"completed_at"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"items"?: NonNullable<Json>,"listening_mask_mode"?: string | null,"max_hint_ratio"?: number,"source_assignment_id"?: string | null,"source_submission_id"?: string | null,"student_id": string,"teacher_id"?: string | null,"teacher_note"?: string | null,"title": string,"track"?: string,"workflow_status"?: string
                  }
                  Update: {
                    "allow_student_toggle_mask"?: boolean | null,"completed_at"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"items"?: NonNullable<Json>,"listening_mask_mode"?: string | null,"max_hint_ratio"?: number,"source_assignment_id"?: string | null,"source_submission_id"?: string | null,"student_id"?: string,"teacher_id"?: string | null,"teacher_note"?: string | null,"title"?: string,"track"?: string,"workflow_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "listening_redo_tasks_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"pin_auth_rate_limits": {
                  Row: {
                    "blocked_until": string | null,"fail_count": number,"ip_hash": string,"rate_key": string,"scope": string,"updated_at": string,"window_started_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_until"?: string | null,"fail_count"?: number,"ip_hash": string,"rate_key": string,"scope": string,"updated_at"?: string,"window_started_at"?: string
                  }
                  Update: {
                    "blocked_until"?: string | null,"fail_count"?: number,"ip_hash"?: string,"rate_key"?: string,"scope"?: string,"updated_at"?: string,"window_started_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"question_issue_reports": {
                  Row: {
                    "container_id": string | null,"container_title": string,"context_snapshot": NonNullable<Json>,"created_at": string,"id": string,"issue_category": string,"item_id": string | null,"item_label": string,"message": string,"module_type": string,"resolved_at": string | null,"status": string,"student_id": string | null,"student_name": string,"teacher_id": string | null,"teacher_reply": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "container_id"?: string | null,"container_title"?: string,"context_snapshot"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"issue_category": string,"item_id"?: string | null,"item_label"?: string,"message": string,"module_type": string,"resolved_at"?: string | null,"status"?: string,"student_id"?: string | null,"student_name"?: string,"teacher_id"?: string | null,"teacher_reply"?: string | null
                  }
                  Update: {
                    "container_id"?: string | null,"container_title"?: string,"context_snapshot"?: NonNullable<Json>,"created_at"?: string,"id"?: string,"issue_category"?: string,"item_id"?: string | null,"item_label"?: string,"message"?: string,"module_type"?: string,"resolved_at"?: string | null,"status"?: string,"student_id"?: string | null,"student_name"?: string,"teacher_id"?: string | null,"teacher_reply"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "question_issue_reports_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"questions": {
                  Row: {
                    "accepted_answers": NonNullable<Json>,"assignment_id": string,"audio_script": string | null,"audio_url": string | null,"chunk_highlights": NonNullable<Json>,"correct_option": string,"evidence_sentence": string | null,"explanation": string,"group_id": string | null,"id": string,"options": NonNullable<Json>,"order_index": number,"part": number,"passage_text": string | null,"question_format": string,"question_text": string,"shared_options_pool": Json | null,"skill_section": string | null,"source_label": string,"target_tags": (string)[],"word_limit_rule": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_answers"?: NonNullable<Json>,"assignment_id": string,"audio_script"?: string | null,"audio_url"?: string | null,"chunk_highlights"?: NonNullable<Json>,"correct_option": string,"evidence_sentence"?: string | null,"explanation"?: string,"group_id"?: string | null,"id"?: string,"options": NonNullable<Json>,"order_index"?: number,"part": number,"passage_text"?: string | null,"question_format"?: string,"question_text": string,"shared_options_pool"?: Json | null,"skill_section"?: string | null,"source_label"?: string,"target_tags"?: (string)[],"word_limit_rule"?: string | null
                  }
                  Update: {
                    "accepted_answers"?: NonNullable<Json>,"assignment_id"?: string,"audio_script"?: string | null,"audio_url"?: string | null,"chunk_highlights"?: NonNullable<Json>,"correct_option"?: string,"evidence_sentence"?: string | null,"explanation"?: string,"group_id"?: string | null,"id"?: string,"options"?: NonNullable<Json>,"order_index"?: number,"part"?: number,"passage_text"?: string | null,"question_format"?: string,"question_text"?: string,"shared_options_pool"?: Json | null,"skill_section"?: string | null,"source_label"?: string,"target_tags"?: (string)[],"word_limit_rule"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "questions_assignment_id_fkey"
      columns: ["assignment_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["id"]
    }
                  ]
                },"reading_activities": {
                  Row: {
                    "activity_type": string,"allow_student_reference": boolean,"answer_key": Json | null,"grading_mode": string,"id": string,"instruction": string,"item_explanations": NonNullable<Json>,"payload": NonNullable<Json>,"possible_answers": Json | null,"section_id": string,"sort_order": number,"teacher_reference": string | null,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_type": string,"allow_student_reference"?: boolean,"answer_key"?: Json | null,"grading_mode"?: string,"id"?: string,"instruction": string,"item_explanations"?: NonNullable<Json>,"payload": NonNullable<Json>,"possible_answers"?: Json | null,"section_id": string,"sort_order"?: number,"teacher_reference"?: string | null,"title"?: string | null
                  }
                  Update: {
                    "activity_type"?: string,"allow_student_reference"?: boolean,"answer_key"?: Json | null,"grading_mode"?: string,"id"?: string,"instruction"?: string,"item_explanations"?: NonNullable<Json>,"payload"?: NonNullable<Json>,"possible_answers"?: Json | null,"section_id"?: string,"sort_order"?: number,"teacher_reference"?: string | null,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reading_activities_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "reading_sections"
      referencedColumns: ["id"]
    }
                  ]
                },"reading_books": {
                  Row: {
                    "wave_only": boolean,
                    "assigned_student_ids": Json | null,"audio_url": string | null,"author": string | null,"content_kind": string | null,"cover_url": string | null,"created_at": string | null,"description": string | null,"folder_id": string | null,"id": string,"level": string | null,"show_answers_after_submit": boolean,"status": string,"story_scene_layers": Json | null,"story_scene_url": string | null,"tags": (string)[],"teacher_id": string | null,"title": string,"worksheet_class_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "wave_only"?: boolean,
                    "assigned_student_ids"?: Json | null,"audio_url"?: string | null,"author"?: string | null,"content_kind"?: string | null,"cover_url"?: string | null,"created_at"?: string | null,"description"?: string | null,"folder_id"?: string | null,"id"?: string,"level"?: string | null,"show_answers_after_submit"?: boolean,"status"?: string,"story_scene_layers"?: Json | null,"story_scene_url"?: string | null,"tags"?: (string)[],"teacher_id"?: string | null,"title": string,"worksheet_class_id"?: string | null
                  }
                  Update: {
                    "wave_only"?: boolean,
                    "assigned_student_ids"?: Json | null,"audio_url"?: string | null,"author"?: string | null,"content_kind"?: string | null,"cover_url"?: string | null,"created_at"?: string | null,"description"?: string | null,"folder_id"?: string | null,"id"?: string,"level"?: string | null,"show_answers_after_submit"?: boolean,"status"?: string,"story_scene_layers"?: Json | null,"story_scene_url"?: string | null,"tags"?: (string)[],"teacher_id"?: string | null,"title"?: string,"worksheet_class_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reading_books_folder_id_fkey"
      columns: ["folder_id"]
isOneToOne: false
      referencedRelation: "assignment_folders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reading_books_worksheet_class_id_fkey"
      columns: ["worksheet_class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["id"]
    }
                  ]
                },"reading_sections": {
                  Row: {
                    "audio_end_sec": number | null,"audio_start_sec": number | null,"audio_url": string | null,"book_id": string,"category": string,"content_markdown": string | null,"id": string,"is_unlocked": boolean,"sort_order": number,"title": string,"word_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "audio_end_sec"?: number | null,"audio_start_sec"?: number | null,"audio_url"?: string | null,"book_id": string,"category": string,"content_markdown"?: string | null,"id"?: string,"is_unlocked"?: boolean,"sort_order"?: number,"title": string,"word_count"?: number
                  }
                  Update: {
                    "audio_end_sec"?: number | null,"audio_start_sec"?: number | null,"audio_url"?: string | null,"book_id"?: string,"category"?: string,"content_markdown"?: string | null,"id"?: string,"is_unlocked"?: boolean,"sort_order"?: number,"title"?: string,"word_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "reading_sections_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "reading_books"
      referencedColumns: ["id"]
    }
                  ]
                },"reading_submissions": {
                  Row: {
                    "answers": NonNullable<Json>,"auto_score": number | null,"auto_total": number | null,"book_id": string,"grading_status": string,"id": string,"manual_evaluations": NonNullable<Json>,"reading_duration_seconds": number,"reading_wpm": number,"reviewed_at": string | null,"section_id": string,"status": string,"student_id": string,"submitted_at": string | null,"teacher_feedback": string | null,"teacher_item_notes": Json | null,"teacher_reviewed_at": string | null,"time_spent_seconds": number | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"auto_score"?: number | null,"auto_total"?: number | null,"book_id": string,"grading_status"?: string,"id"?: string,"manual_evaluations"?: NonNullable<Json>,"reading_duration_seconds"?: number,"reading_wpm"?: number,"reviewed_at"?: string | null,"section_id": string,"status"?: string,"student_id": string,"submitted_at"?: string | null,"teacher_feedback"?: string | null,"teacher_item_notes"?: Json | null,"teacher_reviewed_at"?: string | null,"time_spent_seconds"?: number | null,"updated_at"?: string | null
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"auto_score"?: number | null,"auto_total"?: number | null,"book_id"?: string,"grading_status"?: string,"id"?: string,"manual_evaluations"?: NonNullable<Json>,"reading_duration_seconds"?: number,"reading_wpm"?: number,"reviewed_at"?: string | null,"section_id"?: string,"status"?: string,"student_id"?: string,"submitted_at"?: string | null,"teacher_feedback"?: string | null,"teacher_item_notes"?: Json | null,"teacher_reviewed_at"?: string | null,"time_spent_seconds"?: number | null,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reading_submissions_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "reading_books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reading_submissions_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "reading_sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reading_submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"score_checkpoints": {
                  Row: {
                    "created_at": string,"id": string,"label": string,"listening": number,"note": string | null,"reading": number,"recorded_at": string,"student_id": string,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"label": string,"listening": number,"note"?: string | null,"reading": number,"recorded_at"?: string,"student_id": string,"teacher_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"label"?: string,"listening"?: number,"note"?: string | null,"reading"?: number,"recorded_at"?: string,"student_id"?: string,"teacher_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "score_checkpoints_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"speaking_submissions": {
                  Row: {
                    "attempts": NonNullable<Json>,"graded_at": string | null,"id": string,"latest_recording_url": string | null,"latest_submitted_at": string | null,"model_answer_upgrade": string | null,"rubric_scores": NonNullable<Json>,"student_id": string,"task_id": string,"teacher_overall_feedback": string,"timestamp_notes": NonNullable<Json>,"updated_at": string,"workflow_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: NonNullable<Json>,"graded_at"?: string | null,"id"?: string,"latest_recording_url"?: string | null,"latest_submitted_at"?: string | null,"model_answer_upgrade"?: string | null,"rubric_scores"?: NonNullable<Json>,"student_id": string,"task_id": string,"teacher_overall_feedback"?: string,"timestamp_notes"?: NonNullable<Json>,"updated_at"?: string,"workflow_status"?: string
                  }
                  Update: {
                    "attempts"?: NonNullable<Json>,"graded_at"?: string | null,"id"?: string,"latest_recording_url"?: string | null,"latest_submitted_at"?: string | null,"model_answer_upgrade"?: string | null,"rubric_scores"?: NonNullable<Json>,"student_id"?: string,"task_id"?: string,"teacher_overall_feedback"?: string,"timestamp_notes"?: NonNullable<Json>,"updated_at"?: string,"workflow_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "speaking_submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "speaking_submissions_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "speaking_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"speaking_tasks": {
                  Row: {
                    "assigned_student_ids": NonNullable<Json>,"created_at": string,"due_at": string | null,"external_practice_tool_url": string | null,"id": string,"model_audio_url": string | null,"prep_seconds": number,"prompts": NonNullable<Json>,"reference_script": string | null,"show_script_before_submit": boolean,"speaking_seconds": number,"status": string,"target_class_ids": NonNullable<Json>,"target_vocab_phrases": NonNullable<Json>,"task_mode": string,"teacher_id": string,"title": string,"track": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_student_ids"?: NonNullable<Json>,"created_at"?: string,"due_at"?: string | null,"external_practice_tool_url"?: string | null,"id"?: string,"model_audio_url"?: string | null,"prep_seconds"?: number,"prompts"?: NonNullable<Json>,"reference_script"?: string | null,"show_script_before_submit"?: boolean,"speaking_seconds"?: number,"status"?: string,"target_class_ids"?: NonNullable<Json>,"target_vocab_phrases"?: NonNullable<Json>,"task_mode"?: string,"teacher_id"?: string,"title": string,"track"?: string
                  }
                  Update: {
                    "assigned_student_ids"?: NonNullable<Json>,"created_at"?: string,"due_at"?: string | null,"external_practice_tool_url"?: string | null,"id"?: string,"model_audio_url"?: string | null,"prep_seconds"?: number,"prompts"?: NonNullable<Json>,"reference_script"?: string | null,"show_script_before_submit"?: boolean,"speaking_seconds"?: number,"status"?: string,"target_class_ids"?: NonNullable<Json>,"target_vocab_phrases"?: NonNullable<Json>,"task_mode"?: string,"teacher_id"?: string,"title"?: string,"track"?: string
                  }
                  Relationships: [
                    
                  ]
                },"speed_reading_attempts": {
                  Row: {
                    "attempt_context": string,"comprehension_correct": number,"comprehension_pct": number,"comprehension_total": number,"created_at": string,"id": string,"is_suspicious_wpm": boolean,"pacer_max_wpm": number | null,"reading_seconds": number | null,"scan_avg_seconds": number,"scan_correct": number,"scan_total": number,"student_id": string,"tab_switch_count": number,"task_id": string,"teacher_reviewed_at": string | null,"wpm_score": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_context"?: string,"comprehension_correct"?: number,"comprehension_pct"?: number,"comprehension_total"?: number,"created_at"?: string,"id"?: string,"is_suspicious_wpm"?: boolean,"pacer_max_wpm"?: number | null,"reading_seconds"?: number | null,"scan_avg_seconds"?: number,"scan_correct"?: number,"scan_total"?: number,"student_id": string,"tab_switch_count"?: number,"task_id": string,"teacher_reviewed_at"?: string | null,"wpm_score"?: number | null
                  }
                  Update: {
                    "attempt_context"?: string,"comprehension_correct"?: number,"comprehension_pct"?: number,"comprehension_total"?: number,"created_at"?: string,"id"?: string,"is_suspicious_wpm"?: boolean,"pacer_max_wpm"?: number | null,"reading_seconds"?: number | null,"scan_avg_seconds"?: number,"scan_correct"?: number,"scan_total"?: number,"student_id"?: string,"tab_switch_count"?: number,"task_id"?: string,"teacher_reviewed_at"?: string | null,"wpm_score"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "speed_reading_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "speed_reading_attempts_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "speed_reading_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"speed_reading_tasks": {
                  Row: {
                    "allow_self_practice": boolean,"assigned_student_ids": NonNullable<Json>,"cefr_level": string,"comprehension_questions": NonNullable<Json>,"created_at": string,"custom_chunks": Json | null,"due_at": string | null,"enabled_modes": NonNullable<Json>,"id": string,"pacer_config": NonNullable<Json>,"passage_text": string,"scan_items": NonNullable<Json>,"status": string,"target_class_ids": NonNullable<Json>,"teacher_id": string,"title": string,"topic": string,"track": string,"word_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_self_practice"?: boolean,"assigned_student_ids"?: NonNullable<Json>,"cefr_level"?: string,"comprehension_questions"?: NonNullable<Json>,"created_at"?: string,"custom_chunks"?: Json | null,"due_at"?: string | null,"enabled_modes"?: NonNullable<Json>,"id"?: string,"pacer_config"?: NonNullable<Json>,"passage_text": string,"scan_items"?: NonNullable<Json>,"status"?: string,"target_class_ids"?: NonNullable<Json>,"teacher_id"?: string,"title": string,"topic"?: string,"track"?: string,"word_count"?: number
                  }
                  Update: {
                    "allow_self_practice"?: boolean,"assigned_student_ids"?: NonNullable<Json>,"cefr_level"?: string,"comprehension_questions"?: NonNullable<Json>,"created_at"?: string,"custom_chunks"?: Json | null,"due_at"?: string | null,"enabled_modes"?: NonNullable<Json>,"id"?: string,"pacer_config"?: NonNullable<Json>,"passage_text"?: string,"scan_items"?: NonNullable<Json>,"status"?: string,"target_class_ids"?: NonNullable<Json>,"teacher_id"?: string,"title"?: string,"topic"?: string,"track"?: string,"word_count"?: number
                  }
                  Relationships: [
                    
                  ]
                },"structure_clinic_submissions": {
                  Row: {
                    "anti_cheat_telemetry": NonNullable<Json>,"clinic_id": string,"concept_check_passed": boolean,"graded_at": string | null,"guided_answers": NonNullable<Json>,"guided_score_correct": number,"guided_score_total": number,"id": string,"sentence_corrections": Json | null,"student_id": string,"student_sentences": NonNullable<Json>,"submitted_at": string | null,"teacher_feedback": string | null,"updated_at": string,"workflow_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "anti_cheat_telemetry"?: NonNullable<Json>,"clinic_id": string,"concept_check_passed"?: boolean,"graded_at"?: string | null,"guided_answers"?: NonNullable<Json>,"guided_score_correct"?: number,"guided_score_total"?: number,"id"?: string,"sentence_corrections"?: Json | null,"student_id": string,"student_sentences"?: NonNullable<Json>,"submitted_at"?: string | null,"teacher_feedback"?: string | null,"updated_at"?: string,"workflow_status"?: string
                  }
                  Update: {
                    "anti_cheat_telemetry"?: NonNullable<Json>,"clinic_id"?: string,"concept_check_passed"?: boolean,"graded_at"?: string | null,"guided_answers"?: NonNullable<Json>,"guided_score_correct"?: number,"guided_score_total"?: number,"id"?: string,"sentence_corrections"?: Json | null,"student_id"?: string,"student_sentences"?: NonNullable<Json>,"submitted_at"?: string | null,"teacher_feedback"?: string | null,"updated_at"?: string,"workflow_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "structure_clinic_submissions_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "structure_clinics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "structure_clinic_submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"structure_clinics": {
                  Row: {
                    "assigned_student_ids": NonNullable<Json>,"cefr_or_band": string,"created_at": string,"due_at": string | null,"id": string,"practice_steps": NonNullable<Json>,"status": string,"student_personal_notes": NonNullable<Json>,"target_class_ids": NonNullable<Json>,"target_structure": string,"teacher_id": string,"teacher_personal_note": string | null,"theory_guide": NonNullable<Json>,"title": string,"track": string,"trap_rules": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_student_ids"?: NonNullable<Json>,"cefr_or_band"?: string,"created_at"?: string,"due_at"?: string | null,"id"?: string,"practice_steps"?: NonNullable<Json>,"status"?: string,"student_personal_notes"?: NonNullable<Json>,"target_class_ids"?: NonNullable<Json>,"target_structure": string,"teacher_id"?: string,"teacher_personal_note"?: string | null,"theory_guide"?: NonNullable<Json>,"title": string,"track"?: string,"trap_rules"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "assigned_student_ids"?: NonNullable<Json>,"cefr_or_band"?: string,"created_at"?: string,"due_at"?: string | null,"id"?: string,"practice_steps"?: NonNullable<Json>,"status"?: string,"student_personal_notes"?: NonNullable<Json>,"target_class_ids"?: NonNullable<Json>,"target_structure"?: string,"teacher_id"?: string,"teacher_personal_note"?: string | null,"theory_guide"?: NonNullable<Json>,"title"?: string,"track"?: string,"trap_rules"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"student_feedback_notifications": {
                  Row: {
                    "acknowledged_at": string | null,"container_id": string | null,"created_at": string,"id": string,"module_type": string,"requires_redo": boolean,"section_key": string | null,"seen_at": string | null,"sent_at": string,"source_id": string,"student_followup_note": string | null,"student_id": string,"student_reaction": string | null,"summary_preview": string,"teacher_id": string | null,"teacher_seen_followup_at": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "acknowledged_at"?: string | null,"container_id"?: string | null,"created_at"?: string,"id"?: string,"module_type": string,"requires_redo"?: boolean,"section_key"?: string | null,"seen_at"?: string | null,"sent_at"?: string,"source_id": string,"student_followup_note"?: string | null,"student_id": string,"student_reaction"?: string | null,"summary_preview"?: string,"teacher_id"?: string | null,"teacher_seen_followup_at"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "acknowledged_at"?: string | null,"container_id"?: string | null,"created_at"?: string,"id"?: string,"module_type"?: string,"requires_redo"?: boolean,"section_key"?: string | null,"seen_at"?: string | null,"sent_at"?: string,"source_id"?: string,"student_followup_note"?: string | null,"student_id"?: string,"student_reaction"?: string | null,"summary_preview"?: string,"teacher_id"?: string | null,"teacher_seen_followup_at"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_feedback_notifications_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"student_score_checkpoints": {
                  Row: {
                    "checkpoint_type": string,"id": string,"is_official_full_test": boolean,"listening_score": number,"lucky_guess_rate": number | null,"note": string | null,"reading_score": number,"recorded_at": string,"session_number": number | null,"student_id": string,"title": string,"total_score": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "checkpoint_type": string,"id"?: string,"is_official_full_test"?: boolean,"listening_score": number,"lucky_guess_rate"?: number | null,"note"?: string | null,"reading_score": number,"recorded_at"?: string,"session_number"?: number | null,"student_id": string,"title": string,"total_score"?: never
                  }
                  Update: {
                    "checkpoint_type"?: string,"id"?: string,"is_official_full_test"?: boolean,"listening_score"?: number,"lucky_guess_rate"?: number | null,"note"?: string | null,"reading_score"?: number,"recorded_at"?: string,"session_number"?: number | null,"student_id"?: string,"title"?: string,"total_score"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_score_checkpoints_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"student_sessions": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"last_seen_at": string,"revoked_at": string | null,"student_id": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"last_seen_at"?: string,"revoked_at"?: string | null,"student_id": string,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"last_seen_at"?: string,"revoked_at"?: string | null,"student_id"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_sessions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"student_tag_attempts": {
                  Row: {
                    "assignment_id": string | null,"attempt_date": string,"attempted_at": string,"audio_replay_count": number,"id": string,"is_correct": boolean,"is_interleaved": boolean,"is_lucky_guess": boolean,"is_unseen": boolean,"meets_cbt_threshold": boolean,"part": number | null,"question_id": string | null,"student_id": string,"submission_id": string | null,"tag_id": string,"teacher_id": string,"time_spent_seconds": number
                  }
                  ComputedFields: never
                  Insert: {
                    "assignment_id"?: string | null,"attempt_date"?: string,"attempted_at"?: string,"audio_replay_count"?: number,"id"?: string,"is_correct"?: boolean,"is_interleaved"?: boolean,"is_lucky_guess"?: boolean,"is_unseen"?: boolean,"meets_cbt_threshold"?: boolean,"part"?: number | null,"question_id"?: string | null,"student_id": string,"submission_id"?: string | null,"tag_id": string,"teacher_id": string,"time_spent_seconds"?: number
                  }
                  Update: {
                    "assignment_id"?: string | null,"attempt_date"?: string,"attempted_at"?: string,"audio_replay_count"?: number,"id"?: string,"is_correct"?: boolean,"is_interleaved"?: boolean,"is_lucky_guess"?: boolean,"is_unseen"?: boolean,"meets_cbt_threshold"?: boolean,"part"?: number | null,"question_id"?: string | null,"student_id"?: string,"submission_id"?: string | null,"tag_id"?: string,"teacher_id"?: string,"time_spent_seconds"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_tag_attempts_assignment_id_fkey"
      columns: ["assignment_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_tag_attempts_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_tag_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "student_tag_attempts_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"student_tag_mastery": {
                  Row: {
                    "id": string,"mastered_at": string | null,"recent_unseen_accuracy": number | null,"relapse_count": number,"relapsed_at": string | null,"resolved_old_errors": number,"status": string,"student_id": string,"tag_id": string,"teacher_id": string,"total_old_errors": number,"transfer_distinct_days": number,"transfer_valid_passes": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"mastered_at"?: string | null,"recent_unseen_accuracy"?: number | null,"relapse_count"?: number,"relapsed_at"?: string | null,"resolved_old_errors"?: number,"status"?: string,"student_id": string,"tag_id": string,"teacher_id": string,"total_old_errors"?: number,"transfer_distinct_days"?: number,"transfer_valid_passes"?: number,"updated_at"?: string
                  }
                  Update: {
                    "id"?: string,"mastered_at"?: string | null,"recent_unseen_accuracy"?: number | null,"relapse_count"?: number,"relapsed_at"?: string | null,"resolved_old_errors"?: number,"status"?: string,"student_id"?: string,"tag_id"?: string,"teacher_id"?: string,"total_old_errors"?: number,"transfer_distinct_days"?: number,"transfer_valid_passes"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "student_tag_mastery_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"students": {
                  Row: {
                    "active_tracks": (string)[],"baseline_listening": number,"baseline_reading": number,"baseline_scores": NonNullable<Json>,"buffer_target_score": number | null,"completed_sessions": number,"created_at": string,"current_listening": number,"current_reading": number,"current_scores": NonNullable<Json>,"id": string,"is_demo_account": boolean,"is_test_student": boolean,"name": string,"pin_code": string,"target_listening": number,"target_reading": number,"target_score": number,"teacher_id": string,"total_sessions": number,"track_targets": NonNullable<Json>,"vocab_goal_count": number,"vocab_study_direction": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_tracks"?: (string)[],"baseline_listening"?: number,"baseline_reading"?: number,"baseline_scores"?: NonNullable<Json>,"buffer_target_score"?: number | null,"completed_sessions"?: number,"created_at"?: string,"current_listening"?: number,"current_reading"?: number,"current_scores"?: NonNullable<Json>,"id"?: string,"is_demo_account"?: boolean,"is_test_student"?: boolean,"name": string,"pin_code": string,"target_listening"?: number,"target_reading"?: number,"target_score"?: number,"teacher_id"?: string,"total_sessions"?: number,"track_targets"?: NonNullable<Json>,"vocab_goal_count"?: number,"vocab_study_direction"?: string
                  }
                  Update: {
                    "active_tracks"?: (string)[],"baseline_listening"?: number,"baseline_reading"?: number,"baseline_scores"?: NonNullable<Json>,"buffer_target_score"?: number | null,"completed_sessions"?: number,"created_at"?: string,"current_listening"?: number,"current_reading"?: number,"current_scores"?: NonNullable<Json>,"id"?: string,"is_demo_account"?: boolean,"is_test_student"?: boolean,"name"?: string,"pin_code"?: string,"target_listening"?: number,"target_reading"?: number,"target_score"?: number,"teacher_id"?: string,"total_sessions"?: number,"track_targets"?: NonNullable<Json>,"vocab_goal_count"?: number,"vocab_study_direction"?: string
                  }
                  Relationships: [
                    
                  ]
                },"submission_answers": {
                  Row: {
                    "answer_change_count": number,"audio_replay_count": number,"id": string,"initial_option": string | null,"is_correct": boolean,"is_lucky_guess": boolean,"multi_selected_options": Json | null,"question_id": string,"selected_option": string | null,"submission_id": string,"text_answer": string | null,"time_spent_seconds": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answer_change_count"?: number,"audio_replay_count"?: number,"id"?: string,"initial_option"?: string | null,"is_correct"?: boolean,"is_lucky_guess"?: boolean,"multi_selected_options"?: Json | null,"question_id": string,"selected_option"?: string | null,"submission_id": string,"text_answer"?: string | null,"time_spent_seconds"?: number
                  }
                  Update: {
                    "answer_change_count"?: number,"audio_replay_count"?: number,"id"?: string,"initial_option"?: string | null,"is_correct"?: boolean,"is_lucky_guess"?: boolean,"multi_selected_options"?: Json | null,"question_id"?: string,"selected_option"?: string | null,"submission_id"?: string,"text_answer"?: string | null,"time_spent_seconds"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "submission_answers_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submission_answers_submission_id_fkey"
      columns: ["submission_id"]
isOneToOne: false
      referencedRelation: "submissions"
      referencedColumns: ["id"]
    }
                  ]
                },"submissions": {
                  Row: {
                    "distribution_id": string | null,
                    "assignment_id": string,"client_attempt_id": string | null,"id": string,"redo_note": string | null,"scaled_score": number | null,"score_correct": number,"score_scale_type": string,"score_total": number,"section_breakdown": NonNullable<Json>,"started_at": string,"status": string,"student_id": string,"submitted_at": string,"tab_switch_count": number,"teacher_feedback": string | null,"teacher_reviewed_at": string | null,"time_log_by_part": NonNullable<Json>,"total_seconds": number
                  }
                  ComputedFields: never
                  Insert: {
                    "distribution_id"?: string | null,
                    "assignment_id": string,"client_attempt_id"?: string | null,"id"?: string,"redo_note"?: string | null,"scaled_score"?: number | null,"score_correct"?: number,"score_scale_type"?: string,"score_total"?: number,"section_breakdown"?: NonNullable<Json>,"started_at"?: string,"status"?: string,"student_id": string,"submitted_at"?: string,"tab_switch_count"?: number,"teacher_feedback"?: string | null,"teacher_reviewed_at"?: string | null,"time_log_by_part"?: NonNullable<Json>,"total_seconds"?: number
                  }
                  Update: {
                    "distribution_id"?: string | null,
                    "assignment_id"?: string,"client_attempt_id"?: string | null,"id"?: string,"redo_note"?: string | null,"scaled_score"?: number | null,"score_correct"?: number,"score_scale_type"?: string,"score_total"?: number,"section_breakdown"?: NonNullable<Json>,"started_at"?: string,"status"?: string,"student_id"?: string,"submitted_at"?: string,"tab_switch_count"?: number,"teacher_feedback"?: string | null,"teacher_reviewed_at"?: string | null,"time_log_by_part"?: NonNullable<Json>,"total_seconds"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "submissions_assignment_id_fkey"
      columns: ["assignment_id"]
isOneToOne: false
      referencedRelation: "assignments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"teacher_pedagogy_settings": {
                  Row: {
                    "mastery_streak_threshold": number,"teacher_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "mastery_streak_threshold"?: number,"teacher_id": string,"updated_at"?: string
                  }
                  Update: {
                    "mastery_streak_threshold"?: number,"teacher_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"video_response_assignments": {
                  Row: {
                    "class_id": string,"created_at": string,"id": string,"instructions": string,"questions": (string)[],"status": string,"teacher_id": string,"title": string,"updated_at": string,"video_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "class_id": string,"created_at"?: string,"id"?: string,"instructions"?: string,"questions": (string)[],"status"?: string,"teacher_id": string,"title": string,"updated_at"?: string,"video_url"?: string | null
                  }
                  Update: {
                    "class_id"?: string,"created_at"?: string,"id"?: string,"instructions"?: string,"questions"?: (string)[],"status"?: string,"teacher_id"?: string,"title"?: string,"updated_at"?: string,"video_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "video_response_assignments_class_id_fkey"
      columns: ["class_id"]
isOneToOne: false
      referencedRelation: "classes"
      referencedColumns: ["id"]
    }
                  ]
                },"video_response_submissions": {
                  Row: {
                    "answers": (string)[],"assignment_id": string,"display_revision": number | null,"feedback": string | null,"hidden_answer_indexes": (number)[],"id": string,"reviewed_at": string | null,"revision": number | null,"student_id": string,"submitted_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers": (string)[],"assignment_id": string,"display_revision"?: number | null,"feedback"?: string | null,"hidden_answer_indexes"?: (number)[],"id"?: string,"reviewed_at"?: string | null,"revision"?: number | null,"student_id": string,"submitted_at"?: string
                  }
                  Update: {
                    "answers"?: (string)[],"assignment_id"?: string,"display_revision"?: number | null,"feedback"?: string | null,"hidden_answer_indexes"?: (number)[],"id"?: string,"reviewed_at"?: string | null,"revision"?: number | null,"student_id"?: string,"submitted_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "video_response_submissions_assignment_id_fkey"
      columns: ["assignment_id"]
isOneToOne: false
      referencedRelation: "video_response_assignments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "video_response_submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"vocab_cards": {
                  Row: {
                    "cohort": string,"common_trap_meaning": string,"contributor_name": string | null,"created_at": string,"created_by_student_id": string | null,"en_to_vi_correct": number,"en_to_vi_wrong": number,"example_sentence": string,"id": string,"is_shared": boolean,"last_review_direction": string | null,"last_reviewed_at": string | null,"library_id": string | null,"mastery_level": number,"media_type": string | null,"media_url": string | null,"next_review_at": string,"part_of_speech": string,"requested_by": string,"source_label": string,"status": string,"student_id": string,"student_note": string | null,"teacher_id": string,"toeic_meaning": string,"vi_to_en_correct": number,"vi_to_en_wrong": number,"word": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cohort"?: string,"common_trap_meaning": string,"contributor_name"?: string | null,"created_at"?: string,"created_by_student_id"?: string | null,"en_to_vi_correct"?: number,"en_to_vi_wrong"?: number,"example_sentence": string,"id"?: string,"is_shared"?: boolean,"last_review_direction"?: string | null,"last_reviewed_at"?: string | null,"library_id"?: string | null,"mastery_level"?: number,"media_type"?: string | null,"media_url"?: string | null,"next_review_at"?: string,"part_of_speech"?: string,"requested_by"?: string,"source_label"?: string,"status"?: string,"student_id": string,"student_note"?: string | null,"teacher_id"?: string,"toeic_meaning": string,"vi_to_en_correct"?: number,"vi_to_en_wrong"?: number,"word": string
                  }
                  Update: {
                    "cohort"?: string,"common_trap_meaning"?: string,"contributor_name"?: string | null,"created_at"?: string,"created_by_student_id"?: string | null,"en_to_vi_correct"?: number,"en_to_vi_wrong"?: number,"example_sentence"?: string,"id"?: string,"is_shared"?: boolean,"last_review_direction"?: string | null,"last_reviewed_at"?: string | null,"library_id"?: string | null,"mastery_level"?: number,"media_type"?: string | null,"media_url"?: string | null,"next_review_at"?: string,"part_of_speech"?: string,"requested_by"?: string,"source_label"?: string,"status"?: string,"student_id"?: string,"student_note"?: string | null,"teacher_id"?: string,"toeic_meaning"?: string,"vi_to_en_correct"?: number,"vi_to_en_wrong"?: number,"word"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vocab_cards_created_by_student_id_fkey"
      columns: ["created_by_student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vocab_cards_library_id_fkey"
      columns: ["library_id"]
isOneToOne: false
      referencedRelation: "vocab_library"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vocab_cards_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"vocab_game_sessions": {
                  Row: {
                    "accuracy": number | null,"audition_summary": Json | null,"duration_seconds": number,"game_type": string,"id": string,"is_completed": boolean,"missed_words": Json | null,"played_at": string,"score": number,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy"?: number | null,"audition_summary"?: Json | null,"duration_seconds"?: number,"game_type": string,"id"?: string,"is_completed"?: boolean,"missed_words"?: Json | null,"played_at"?: string,"score"?: number,"student_id": string
                  }
                  Update: {
                    "accuracy"?: number | null,"audition_summary"?: Json | null,"duration_seconds"?: number,"game_type"?: string,"id"?: string,"is_completed"?: boolean,"missed_words"?: Json | null,"played_at"?: string,"score"?: number,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vocab_game_sessions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"vocab_library": {
                  Row: {
                    "common_trap_meaning": string | null,"contributor_name": string | null,"created_at": string | null,"created_by_student_id": string | null,"example_sentence": string | null,"id": string,"is_shared": boolean,"media_type": string | null,"media_url": string | null,"part_of_speech": string | null,"tags": Json | null,"toeic_meaning": string,"updated_at": string | null,"word": string,"word_normalized": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "common_trap_meaning"?: string | null,"contributor_name"?: string | null,"created_at"?: string | null,"created_by_student_id"?: string | null,"example_sentence"?: string | null,"id"?: string,"is_shared"?: boolean,"media_type"?: string | null,"media_url"?: string | null,"part_of_speech"?: string | null,"tags"?: Json | null,"toeic_meaning": string,"updated_at"?: string | null,"word": string,"word_normalized"?: never
                  }
                  Update: {
                    "common_trap_meaning"?: string | null,"contributor_name"?: string | null,"created_at"?: string | null,"created_by_student_id"?: string | null,"example_sentence"?: string | null,"id"?: string,"is_shared"?: boolean,"media_type"?: string | null,"media_url"?: string | null,"part_of_speech"?: string | null,"tags"?: Json | null,"toeic_meaning"?: string,"updated_at"?: string | null,"word"?: string,"word_normalized"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "vocab_library_created_by_student_id_fkey"
      columns: ["created_by_student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"vocab_srs_review_logs": {
                  Row: {
                    "card_id": string,"direction": string,"grade_choice": string | null,"id": string,"is_correct": boolean,"mastery_after": number,"reviewed_at": string,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_id": string,"direction": string,"grade_choice"?: string | null,"id"?: string,"is_correct": boolean,"mastery_after": number,"reviewed_at"?: string,"student_id": string
                  }
                  Update: {
                    "card_id"?: string,"direction"?: string,"grade_choice"?: string | null,"id"?: string,"is_correct"?: boolean,"mastery_after"?: number,"reviewed_at"?: string,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "vocab_srs_review_logs_card_id_fkey"
      columns: ["card_id"]
isOneToOne: false
      referencedRelation: "vocab_cards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "vocab_srs_review_logs_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    }
                  ]
                },"writing_comment_bank": {
                  Row: {
                    "comment_text": string,"created_at": string,"id": string,"short_title": string,"suggested_pattern": string | null,"tag_code": string,"teacher_id": string,"usage_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_text": string,"created_at"?: string,"id"?: string,"short_title": string,"suggested_pattern"?: string | null,"tag_code": string,"teacher_id"?: string,"usage_count"?: number
                  }
                  Update: {
                    "comment_text"?: string,"created_at"?: string,"id"?: string,"short_title"?: string,"suggested_pattern"?: string | null,"tag_code"?: string,"teacher_id"?: string,"usage_count"?: number
                  }
                  Relationships: [
                    
                  ]
                },"writing_error_tags": {
                  Row: {
                    "code": string,"color_hex": string,"description": string,"id": string,"is_active": boolean,"label": string,"sort_order": number,"teacher_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"color_hex"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"label": string,"sort_order"?: number,"teacher_id"?: string
                  }
                  Update: {
                    "code"?: string,"color_hex"?: string,"description"?: string,"id"?: string,"is_active"?: boolean,"label"?: string,"sort_order"?: number,"teacher_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"writing_submissions": {
                  Row: {
                    "annotations": NonNullable<Json>,"assigned_rewrite_mode": string,"completed_at": string | null,"criteria_scores": NonNullable<Json>,"draft1_submitted_at": string | null,"draft1_telemetry": NonNullable<Json>,"draft1_text": string,"draft1_word_count": number,"draft2_submitted_at": string | null,"draft2_telemetry": Json | null,"draft2_text": string | null,"draft2_word_count": number | null,"error_summary_counts": NonNullable<Json>,"flagged_sentence_fixes": Json | null,"graded_at": string | null,"id": string,"sample_upgrade_text": string | null,"student_id": string,"task_id": string,"teacher_final_comment": string | null,"teacher_overall_feedback": string,"updated_at": string,"used_required_items": NonNullable<Json>,"workflow_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "annotations"?: NonNullable<Json>,"assigned_rewrite_mode"?: string,"completed_at"?: string | null,"criteria_scores"?: NonNullable<Json>,"draft1_submitted_at"?: string | null,"draft1_telemetry"?: NonNullable<Json>,"draft1_text"?: string,"draft1_word_count"?: number,"draft2_submitted_at"?: string | null,"draft2_telemetry"?: Json | null,"draft2_text"?: string | null,"draft2_word_count"?: number | null,"error_summary_counts"?: NonNullable<Json>,"flagged_sentence_fixes"?: Json | null,"graded_at"?: string | null,"id"?: string,"sample_upgrade_text"?: string | null,"student_id": string,"task_id": string,"teacher_final_comment"?: string | null,"teacher_overall_feedback"?: string,"updated_at"?: string,"used_required_items"?: NonNullable<Json>,"workflow_status"?: string
                  }
                  Update: {
                    "annotations"?: NonNullable<Json>,"assigned_rewrite_mode"?: string,"completed_at"?: string | null,"criteria_scores"?: NonNullable<Json>,"draft1_submitted_at"?: string | null,"draft1_telemetry"?: NonNullable<Json>,"draft1_text"?: string,"draft1_word_count"?: number,"draft2_submitted_at"?: string | null,"draft2_telemetry"?: Json | null,"draft2_text"?: string | null,"draft2_word_count"?: number | null,"error_summary_counts"?: NonNullable<Json>,"flagged_sentence_fixes"?: Json | null,"graded_at"?: string | null,"id"?: string,"sample_upgrade_text"?: string | null,"student_id"?: string,"task_id"?: string,"teacher_final_comment"?: string | null,"teacher_overall_feedback"?: string,"updated_at"?: string,"used_required_items"?: NonNullable<Json>,"workflow_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "writing_submissions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "students"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "writing_submissions_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "writing_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"writing_tasks": {
                  Row: {
                    "allow_prefill_draft1_on_rewrite": boolean,"assigned_student_ids": NonNullable<Json>,"chart_image_url": string | null,"created_at": string,"due_at": string | null,"id": string,"min_words": number,"prompt_text": string,"required_items": NonNullable<Json>,"rewrite_policy": string,"rubric_notes": string | null,"status": string,"strict_no_paste": boolean,"target_class_ids": NonNullable<Json>,"task_type": string,"teacher_id": string,"time_limit_minutes": number | null,"title": string,"track": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_prefill_draft1_on_rewrite"?: boolean,"assigned_student_ids"?: NonNullable<Json>,"chart_image_url"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"min_words"?: number,"prompt_text": string,"required_items"?: NonNullable<Json>,"rewrite_policy"?: string,"rubric_notes"?: string | null,"status"?: string,"strict_no_paste"?: boolean,"target_class_ids"?: NonNullable<Json>,"task_type"?: string,"teacher_id"?: string,"time_limit_minutes"?: number | null,"title": string,"track"?: string
                  }
                  Update: {
                    "allow_prefill_draft1_on_rewrite"?: boolean,"assigned_student_ids"?: NonNullable<Json>,"chart_image_url"?: string | null,"created_at"?: string,"due_at"?: string | null,"id"?: string,"min_words"?: number,"prompt_text"?: string,"required_items"?: NonNullable<Json>,"rewrite_policy"?: string,"rubric_notes"?: string | null,"status"?: string,"strict_no_paste"?: boolean,"target_class_ids"?: NonNullable<Json>,"task_type"?: string,"teacher_id"?: string,"time_limit_minutes"?: number | null,"title"?: string,"track"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_compute_reading_section_evaluation":
{ Args: { "p_answers"?: Json,"p_section_id": string }; Returns: Json
                           },
"acknowledge_student_feedback":
{ Args: { "p_followup_note"?: string,"p_module_type": string,"p_reaction": string,"p_source_id": string,"p_student_id": string }; Returns: {
              "acknowledged_at": string | null,
"container_id": string | null,
"created_at": string,
"id": string,
"module_type": string,
"requires_redo": boolean,
"section_key": string | null,
"seen_at": string | null,
"sent_at": string,
"source_id": string,
"student_followup_note": string | null,
"student_id": string,
"student_reaction": string | null,
"summary_preview": string,
"teacher_id": string | null,
"teacher_seen_followup_at": string | null,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "student_feedback_notifications"
        isOneToOne: true
        isSetofReturn: false
      } },
"add_student_vocab_by_pin":
{ Args: { "p_common_trap_meaning"?: string,"p_example_sentence"?: string,"p_part_of_speech"?: string,"p_pin": string,"p_source_label"?: string,"p_toeic_meaning": string,"p_word": string }; Returns: Json
                           },
"bulk_sync_audio_scripts_by_code":
{ Args: { "p_scripts": Json }; Returns: Json
                           },
"check_and_record_pin_attempt":
{ Args: { "p_outcome"?: string,"p_scope": string }; Returns: Json
                           },
"check_reading_dialogue":
{ Args: { "p_activity_id": string,"p_book_id": string,"p_names": Json,"p_order": Json,"p_pin"?: string }; Returns: boolean
                           },
"compute_ielts_band":
{ Args: { "p_correct": number,"p_skill_section"?: string,"p_total": number }; Returns: number
                           },
"current_student_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"delete_single_submission":
{ Args: { "p_submission_id": string }; Returns: boolean
                           },
"expand_ielts_variants":
{ Args: { "p_raw": string }; Returns: (string)[]
                           },
"extract_request_ip_hash":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"get_assignment_public_info":
{ Args: { "p_code": string }; Returns: Json
                           },
"get_reading_book_detail":
{ Args: { "p_book_id"?: string,"p_pin"?: string }; Returns: Json
                           },
"get_student_error_redo_tasks":
{ Args: { "p_student_id": string }; Returns: Json
                           },
"get_student_feedback_notifications":
{ Args: { "p_student_id": string }; Returns: {
              "acknowledged_at": string | null,
"container_id": string | null,
"created_at": string,
"id": string,
"module_type": string,
"requires_redo": boolean,
"section_key": string | null,
"seen_at": string | null,
"sent_at": string,
"source_id": string,
"student_followup_note": string | null,
"student_id": string,
"student_reaction": string | null,
"summary_preview": string,
"teacher_id": string | null,
"teacher_seen_followup_at": string | null,
"title": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "student_feedback_notifications"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_student_audition_assets":
{ Args: { "p_pin"?: string }; Returns: Json
                           },
"get_student_audition_shop_state":
{ Args: { "p_pin"?: string }; Returns: Json
                           },
"purchase_audition_shop_item":
{ Args: { "p_item_id": string; "p_pin"?: string }; Returns: Json
                           },
"equip_audition_shop_items":
{ Args: { "p_equipped_avatar_id"?: string; "p_equipped_accessories"?: Json; "p_pin"?: string }; Returns: Json
                           },
"award_audition_match_coins":
{ Args: { "p_score": number; "p_accuracy": number; "p_is_completed"?: boolean; "p_beat_rival"?: boolean; "p_max_combo"?: number; "p_prompt_mode"?: string; "p_pin"?: string }; Returns: Json
                           },
"award_vocab_srs_stars":
{ Args: { "p_card_id": string; "p_grade_choice": string; "p_typed_correct"?: boolean; "p_pin"?: string }; Returns: Json
                           },
"award_vocab_game_stars":
{ Args: { "p_game_type": string; "p_accuracy": number; "p_duration_seconds": number; "p_source_mode"?: string; "p_pin"?: string }; Returns: Json
                           },
"get_student_audition_history":
{ Args: { "p_limit"?: number,"p_pin"?: string }; Returns: Json
                           },
"get_student_audition_songs":
{ Args: { "p_pin"?: string }; Returns: Json
                           },
"get_student_listening_redo_detail":
{ Args: { "p_redo_task_id": string,"p_student_id": string }; Returns: Json
                           },
"get_student_listening_redos":
{ Args: { "p_student_id": string }; Returns: Json
                           },
"get_student_pedagogy_settings":
{ Args: { "p_pin"?: string,"p_student_id"?: string }; Returns: Json
                           },
 "set_paraphrase_srs_pin":
{ Args: { p_student_id: string; p_mapping_id: string; p_pinned: boolean }; Returns: undefined },
"record_paraphrase_srs_review":
{ Args: { p_student_id: string; p_mapping_id: string; p_grade: string; p_hints_used?: number; p_direction?: string }; Returns: {
  id: string; student_id: string; mapping_id: string; srs_stage: number; ease_factor: number; interval_days: number;
  consecutive_correct: number; wrong_attempts: number; last_typed_direction: string; next_review_at: string;
  last_practiced_at: string | null; created_at: string;
} },
"get_student_progress_summary":
{ Args: { "p_pin": string }; Returns: Json
                           },
"get_student_question_issue_reports":
{ Args: { "p_student_id": string }; Returns: {
              "container_id": string | null,
"container_title": string,
"context_snapshot": NonNullable<Json>,
"created_at": string,
"id": string,
"issue_category": string,
"item_id": string | null,
"item_label": string,
"message": string,
"module_type": string,
"resolved_at": string | null,
"status": string,
"student_id": string | null,
"student_name": string,
"teacher_id": string | null,
"teacher_reply": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "question_issue_reports"
        isOneToOne: false
        isSetofReturn: true
      } },
"get_student_reading_books":
{ Args: { "p_pin"?: string }; Returns: Json
                           },
"get_student_speaking_hub":
{ Args: { "p_pin_code": string }; Returns: Json
                           },
"get_student_speaking_task_detail":
{ Args: { "p_pin_code": string,"p_task_id": string }; Returns: Json
                           },
"get_student_reading_wpm_baseline":
{ Args: { "p_pin_code"?: string,"p_student_id"?: string }; Returns: Json
                           },
"get_student_speed_reading_hub":
{ Args: { "p_pin_code"?: string,"p_student_id"?: string }; Returns: Json
                           },
"get_student_structure_clinic_detail":
{ Args: { "p_clinic_id": string,"p_pin_code": string }; Returns: Json
                           },
"get_student_structure_clinics":
{ Args: { "p_pin_code": string }; Returns: Json
                           },
"get_student_vocab_deck":
{ Args: { "p_pin": string,"p_student_id"?: string }; Returns: Json
                           },
"get_student_weakness_profile":
{ Args: { "p_pin": string }; Returns: Json
                           },
"get_student_writing_hub":
{ Args: { "p_pin_code": string }; Returns: Json
                           },
"get_student_writing_task_detail":
{ Args: { "p_pin_code": string,"p_task_id": string }; Returns: Json
                           },
"get_teacher_ai_usage_summary":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"get_teacher_student_audition_analytics":
{ Args: { "p_limit"?: number,"p_student_id"?: string }; Returns: Json
                           },
"grade_student_vocab_card":
{ Args: { "p_card_id": string,"p_direction"?: string,"p_grade_choice"?: string,"p_is_correct"?: boolean,"p_mastery_level"?: number,"p_next_review_at"?: string,"p_pin"?: string }; Returns: Json
                           },
"grade_text_answer":
{ Args: { "p_accepted_answers": Json,"p_fallback_correct"?: string,"p_student_text": string }; Returns: boolean
                           },
"issue_or_refresh_student_session":
{ Args: { "p_student_id": string }; Returns: Json
                           },
"login_student_hub":
{ Args: { "p_pin": string }; Returns: Json
                           },
"mark_student_feedback_seen":
{ Args: { "p_module_type": string,"p_source_id": string,"p_student_id": string }; Returns: {
              "acknowledged_at": string | null,
"container_id": string | null,
"created_at": string,
"id": string,
"module_type": string,
"requires_redo": boolean,
"section_key": string | null,
"seen_at": string | null,
"sent_at": string,
"source_id": string,
"student_followup_note": string | null,
"student_id": string,
"student_reaction": string | null,
"summary_preview": string,
"teacher_id": string | null,
"teacher_seen_followup_at": string | null,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "student_feedback_notifications"
        isOneToOne: true
        isSetofReturn: false
      } },
"mark_submission_teacher_reviewed":
{ Args: { "p_module": string,"p_submission_id": string }; Returns: Json
                           },
"normalize_question_code":
{ Args: { "p_text": string }; Returns: string
                           },
"persist_optimized_vocab_media":
{ Args: { "p_card_id": string,"p_media_type"?: string,"p_media_url": string }; Returns: boolean
                           },
"recompute_student_tag_mastery":
{ Args: { "p_student_id": string,"p_tag_id": string }; Returns: {
              "id": string,
"mastered_at": string | null,
"recent_unseen_accuracy": number | null,
"relapse_count": number,
"relapsed_at": string | null,
"resolved_old_errors": number,
"status": string,
"student_id": string,
"tag_id": string,
"teacher_id": string,
"total_old_errors": number,
"transfer_distinct_days": number,
"transfer_valid_passes": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "student_tag_mastery"
        isOneToOne: true
        isSetofReturn: false
      } },
"record_error_review_attempt":
{ Args: { "p_error_bank_id": string,"p_is_correct"?: boolean,"p_is_lucky_guess"?: boolean,"p_pin"?: string,"p_selected_option"?: string,"p_verified_reason"?: boolean }; Returns: Json
                           },
"record_self_practice_attempt":
{ Args: { "p_error_bank_id": string,"p_is_correct": boolean,"p_pin": string }; Returns: Json
                           },
"reset_assignment_data":
{ Args: { "p_assignment_id": string }; Returns: Json
                           },
"reset_demo_student_history":
{ Args: { "p_student_id": string }; Returns: Json
                           },
"reset_test_student_data":
{ Args: { "p_student_id": string }; Returns: Json
                           },
"resolve_authorized_student_id":
{ Args: { "p_pin"?: string,"p_student_id"?: string }; Returns: string
                           },
"revoke_current_student_session":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"save_and_sync_question_audio_script":
{ Args: { "p_audio_script": string,"p_question_code"?: string,"p_question_id": string }; Returns: Json
                           },
"save_audition_session_analytics":
{ Args: { "p_accuracy"?: number,"p_duration_seconds": number,"p_is_completed"?: boolean,"p_missed_words"?: Json,"p_pin": string,"p_score": number,"p_summary"?: Json,"p_word_results"?: Json }; Returns: Json
                           },
"save_student_listening_redo_item":
{ Args: { "p_item_progress": Json,"p_question_id": string,"p_redo_task_id": string,"p_student_id": string }; Returns: Json
                           },
"submit_reading_section_checked":
{ Args: { p_answers: Json, p_book_id: string, p_section_id: string, p_expected_version?: string, p_pin?: string, p_reading_duration_seconds?: number, p_reading_wpm?: number, p_time_spent_seconds?: number }; Returns: Json },
"save_student_reading_section":
{ Args: { "p_answers"?: Json,"p_book_id"?: string,"p_pin"?: string,"p_reading_duration_seconds"?: number,"p_reading_wpm"?: number,"p_section_id"?: string,"p_status"?: string,"p_time_spent_seconds"?: number }; Returns: Json
                           },
"save_student_vocab_study_direction":
{ Args: { "p_direction": string,"p_pin"?: string }; Returns: Json
                           },
"save_vocab_game_session":
{ Args: { "p_accuracy"?: number,"p_duration_seconds": number,"p_game_type": string,"p_missed_words"?: Json,"p_pin": string,"p_score": number }; Returns: Json
                           },
"seed_default_writing_error_tags":
{ Args: { "p_teacher_id": string }; Returns: undefined
                           },
"start_student_exam":
{ Args: { "p_code": string,"p_pin"?: string }; Returns: Json
                           },
"start_student_vocab_session":
{ Args: { "p_pin": string,"p_student_id"?: string }; Returns: Json
                           },
"student_add_shared_vocab_word":
{ Args: { "p_common_trap_meaning"?: string,"p_example_sentence"?: string,"p_media_type"?: string,"p_media_url"?: string,"p_part_of_speech"?: string,"p_pin"?: string,"p_source_label"?: string,"p_student_id"?: string,"p_toeic_meaning"?: string,"p_word"?: string }; Returns: Json
                           },
"student_add_vocab_card":
{ Args: { "p_example_sentence"?: string,"p_pin": string,"p_source_label"?: string,"p_student_note"?: string,"p_word": string }; Returns: Json
                           },
"submit_question_issue_report":
{ Args: { "p_container_id"?: string,"p_container_title"?: string,"p_context_snapshot"?: Json,"p_issue_category"?: string,"p_item_id"?: string,"p_item_label"?: string,"p_message"?: string,"p_module_type"?: string,"p_student_id"?: string,"p_student_name"?: string }; Returns: {
              "container_id": string | null,
"container_title": string,
"context_snapshot": NonNullable<Json>,
"created_at": string,
"id": string,
"issue_category": string,
"item_id": string | null,
"item_label": string,
"message": string,
"module_type": string,
"resolved_at": string | null,
"status": string,
"student_id": string | null,
"student_name": string,
"teacher_id": string | null,
"teacher_reply": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "question_issue_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"submit_speed_reading_attempt":
{ Args: { "p_attempt_context"?: string,"p_comprehension_correct"?: number,"p_pacer_max_wpm"?: number,"p_pin_code"?: string,"p_quiz_answers"?: Json,"p_reading_seconds"?: number,"p_scan_answers"?: Json,"p_scan_avg_seconds"?: number,"p_scan_correct"?: number,"p_student_id"?: string,"p_tab_switch_count"?: number,"p_task_id": string }; Returns: Json
                           },
"submit_student_error_redo_task":
{ Args: { "p_answers": Json,"p_score_correct"?: number,"p_score_total"?: number,"p_student_id": string,"p_task_id": string }; Returns: Json
                           },
"submit_student_exam":
{ Args: { "p_answers"?: Json,"p_auto_analysis"?: Json,"p_client_attempt_id"?: string,"p_code": string,"p_pin"?: string,"p_started_at"?: string,"p_tab_switch_count"?: number,"p_tag_attempts"?: Json,"p_time_log_by_part"?: Json,"p_total_seconds"?: number }; Returns: Json
                           },
"submit_student_speaking_link":
{ Args: { "p_external_score_pct"?: number,"p_pin_code": string,"p_recording_url": string,"p_result_screenshot_url"?: string,"p_source_type"?: string,"p_student_note"?: string,"p_task_id": string }; Returns: Json
                           },
"submit_student_structure_clinic":
{ Args: { "p_anti_cheat_telemetry"?: Json,"p_clinic_id": string,"p_concept_check_passed"?: boolean,"p_guided_answers"?: Json,"p_guided_score_correct"?: number,"p_guided_score_total"?: number,"p_pin_code": string,"p_student_sentences"?: Json }; Returns: Json
                           },
"submit_student_writing_draft1":
{ Args: { "p_draft1_text": string,"p_draft1_word_count": number,"p_pin_code": string,"p_task_id": string,"p_telemetry"?: Json,"p_used_required_items"?: Json }; Returns: Json
                           },
"submit_student_writing_rewrite":
{ Args: { "p_draft2_text": string,"p_draft2_word_count": number,"p_flagged_sentence_fixes"?: Json,"p_pin_code": string,"p_task_id": string,"p_telemetry"?: Json }; Returns: Json
                           },
"sync_student_question_outcomes":
{ Args: { "p_mastery_threshold"?: number,"p_outcomes": Json,"p_student_id": string }; Returns: Json
                           },
"teacher_bulk_apply_reading_answer_key":
{ Args: { "p_book_id": string,"p_items"?: Json,"p_regrade_auto"?: boolean }; Returns: Json
                           },
"teacher_grade_reading_submission":
{ Args: { "p_grading_status"?: string,"p_manual_evaluations"?: Json,"p_redo_required"?: boolean,"p_submission_id": string,"p_teacher_feedback"?: string,"p_teacher_item_notes"?: Json }; Returns: Json
                           },
"teacher_video_matrix": { Args: never; Returns: Json },
"teacher_grading_queue":
{ Args: { "p_filters": Json }; Returns: Json
                           },
"unlock_error_review_early":
{ Args: { "p_error_bank_id": string }; Returns: Json
                           },
"update_question_key_and_regrade":
{ Args: { "p_new_correct_option": string,"p_question_id": string,"p_sync_same_code"?: boolean }; Returns: Json
                           },
"upsert_student_feedback_notification":
{ Args: { "p_container_id"?: string,"p_module_type": string,"p_requires_redo"?: boolean,"p_section_key"?: string,"p_source_id": string,"p_student_id": string,"p_summary_preview"?: string,"p_title": string }; Returns: {
              "acknowledged_at": string | null,
"container_id": string | null,
"created_at": string,
"id": string,
"module_type": string,
"requires_redo": boolean,
"section_key": string | null,
"seen_at": string | null,
"sent_at": string,
"source_id": string,
"student_followup_note": string | null,
"student_id": string,
"student_reaction": string | null,
"summary_preview": string,
"teacher_id": string | null,
"teacher_seen_followup_at": string | null,
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "student_feedback_notifications"
        isOneToOne: true
        isSetofReturn: false
      } },
"upsert_teacher_error_interventions":
{ Args: { "p_items": Json }; Returns: number
                           },
"upsert_teacher_pedagogy_settings":
{ Args: { "p_mastery_streak_threshold": number }; Returns: Json
                           },
"verify_or_edit_error_tags":
{ Args: { "p_error_tags"?: (string)[],"p_ids": (string)[],"p_mark_as_teacher_edit"?: boolean,"p_primary_tag"?: string,"p_sub_skill"?: string,"p_teacher_note"?: string }; Returns: number
                           },
"verify_student_pin":
{ Args: { "p_assignment_code"?: string,"p_pin": string,"p_student_id"?: string }; Returns: Json
                           },
"video_worksheet_student_current_markdown":
{ Args: { "p_assignment_id": string,"p_expected_student_id": string,"p_seen_revision"?: number }; Returns: Json
                           },
"video_worksheet_student_get":
{ Args: { "p_assignment_id": string,"p_expected_student_id": string }; Returns: Json
                           },
"video_worksheet_student_get_grading":
{ Args: { "p_assignment_id": string,"p_expected_student_id": string }; Returns: Json
                           },
"video_worksheet_student_list":
{ Args: { "p_expected_student_id": string }; Returns: Json
                           },
"video_worksheet_student_open_revision":
{ Args: { "p_assignment_id": string,"p_expected_student_id": string,"p_preferred_revision"?: number }; Returns: Json
                           },
"video_worksheet_student_submit":
{ Args: { "p_answers": (string)[],"p_assignment_id": string,"p_expected_student_id": string }; Returns: Json
                           },
"video_worksheet_student_submit_display_revision":
{ Args: { "p_answers": (string)[],"p_assignment_id": string,"p_display_revision": number,"p_expected_student_id": string,"p_revision": number }; Returns: Json
                           },
"video_worksheet_student_submit_revision":
{ Args: { "p_answers": (string)[],"p_assignment_id": string,"p_expected_student_id": string,"p_revision": number }; Returns: Json
                           },
"video_worksheet_teacher_feedback":
{ Args: { "p_feedback": string,"p_submission_id": string }; Returns: Json
                           },
"video_worksheet_teacher_get":
{ Args: { "p_assignment_id": string }; Returns: Json
                           },
"video_worksheet_teacher_get_answer_keys":
{ Args: { "p_assignment_id": string }; Returns: Json
                           },
"video_worksheet_teacher_get_revision":
{ Args: { "p_assignment_id": string }; Returns: Json
                           },
"video_worksheet_teacher_get_submission_grades":
{ Args: { "p_assignment_id": string }; Returns: Json
                           },
"video_worksheet_teacher_list":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"video_worksheet_teacher_save":
{ Args: { "p_class_id": string,"p_create_key"?: string,"p_id"?: string,"p_instructions": string,"p_questions": (string)[],"p_status": string,"p_title": string,"p_video_url": string }; Returns: Json
                           },
"video_worksheet_teacher_save_answer_keys":
{ Args: { "p_assignment_id": string,"p_keys": Json }; Returns: Json
                           },
"video_worksheet_teacher_save_grading":
{ Args: { "p_confirm"?: boolean,"p_feedback"?: string,"p_grades": Json,"p_submission_id": string }; Returns: Json
                           },
"video_worksheet_teacher_save_revision":
{ Args: { "p_assignment_id": string,"p_expected_revision": number,"p_instructions": string,"p_request_id": string,"p_teacher_guidance": string }; Returns: Json
                           },
"video_worksheet_teacher_save_revision_with_visibility":
{ Args: { "p_assignment_id": string,"p_expected_revision": number,"p_hidden_answer_indexes": (number)[],"p_instructions": string,"p_request_id": string,"p_teacher_guidance": string }; Returns: Json
                           },
"video_worksheet_teacher_submission_revision":
{ Args: { "p_assignment_id": string,"p_submission_id": string }; Returns: Json
                           },
"video_worksheet_teacher_submissions":
{ Args: { "p_assignment_id": string }; Returns: Json
                           },
"claim_initial_solo_teacher":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"is_approved_teacher":
{ Args: { "p_uid"?: string }; Returns: boolean
                           },
"teacher_issue_student_login_link":
{ Args: { "p_student_id": string,"p_ttl_hours"?: number }; Returns: Json
                           },
"redeem_student_login_link":
{ Args: { "p_token": string }; Returns: Json
                           },
"sync_student_daily_session":
{ Args: { "p_budget_minutes"?: number,"p_completed_total"?: number,"p_date_key": string,"p_is_all_clear"?: boolean,"p_payload"?: Json,"p_remaining_total"?: number }; Returns: Json
                           },
"get_student_daily_session_history":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"get_teacher_student_momentum_alerts":
{ Args: { "p_inactive_days"?: number }; Returns: Json
                           },
"record_student_visit":
{ Args: { "p_detail"?: string,"p_device"?: string,"p_tab"?: string }; Returns: Json
                           },
"get_teacher_student_visit_summary":
{ Args: { "p_days"?: number }; Returns: Json
                           },
"get_teacher_student_visit_heatmap":
{ Args: { "p_days"?: number,"p_student_id"?: string }; Returns: Json
                           },
"get_teacher_student_activity_detail":
{ Args: { "p_days"?: number,"p_student_id": string }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
