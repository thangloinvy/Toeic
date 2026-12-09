// BOOTSTRAP_PENDING_DOCKER_SYNC
// Generated deterministically from supabase/migrations/000..032.
// Replace cleanly by running: npm run db:types (with local Docker Supabase running)
// or by dispatching `.github/workflows/ci-verify.yml` (`commit_synced_types: true`).

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      ai_usage_logs: {
        Row: {
          completion_tokens: number;
          created_at: string;
          error_code: string | null;
          id: string;
          latency_ms: number;
          metadata: Json;
          model: string;
          prompt_tokens: number;
          provider: string;
          teacher_id: string;
          total_tokens: number;
        };
        Insert: {
          completion_tokens?: number | null;
          created_at?: string | null;
          error_code?: string | null;
          id?: string | null;
          latency_ms?: number | null;
          metadata?: Json | null;
          model?: string | null;
          prompt_tokens?: number | null;
          provider?: string | null;
          teacher_id?: string | null;
          total_tokens?: number | null;
        };
        Update: {
          completion_tokens?: number | null;
          created_at?: string | null;
          error_code?: string | null;
          id?: string | null;
          latency_ms?: number | null;
          metadata?: Json | null;
          model?: string | null;
          prompt_tokens?: number | null;
          provider?: string | null;
          teacher_id?: string | null;
          total_tokens?: number | null;
        };
        Relationships: [];
      };
      assignment_folders: {
        Row: {
          color: string;
          created_at: string;
          id: string;
          name: string;
          parent_id: string | null;
          sort_order: number;
          teacher_id: string;
        };
        Insert: {
          color?: string | null;
          created_at?: string | null;
          id?: string | null;
          name?: string | null;
          parent_id?: string | null;
          sort_order?: number | null;
          teacher_id?: string | null;
        };
        Update: {
          color?: string | null;
          created_at?: string | null;
          id?: string | null;
          name?: string | null;
          parent_id?: string | null;
          sort_order?: number | null;
          teacher_id?: string | null;
        };
        Relationships: [];
      };
      assignments: {
        Row: {
          allow_student_toggle_mask: boolean;
          assigned_student_ids: Json;
          code: string;
          created_at: string;
          due_at: string | null;
          folder_id: string | null;
          id: string;
          listening_mask_mode: string;
          max_audio_replays: number | null;
          module_type: string;
          pre_read_seconds: number | null;
          show_result_immediately: boolean;
          status: string;
          student_id: string | null;
          target_class_ids: Json;
          teacher_id: string;
          time_limit_minutes: number;
          title: string;
          track: string;
          type: string;
        };
        Insert: {
          allow_student_toggle_mask?: boolean | null;
          assigned_student_ids?: Json | null;
          code?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          folder_id?: string | null;
          id?: string | null;
          listening_mask_mode?: string | null;
          max_audio_replays?: number | null;
          module_type?: string | null;
          pre_read_seconds?: number | null;
          show_result_immediately?: boolean | null;
          status?: string | null;
          student_id?: string | null;
          target_class_ids?: Json | null;
          teacher_id?: string | null;
          time_limit_minutes?: number | null;
          title?: string | null;
          track?: string | null;
          type?: string | null;
        };
        Update: {
          allow_student_toggle_mask?: boolean | null;
          assigned_student_ids?: Json | null;
          code?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          folder_id?: string | null;
          id?: string | null;
          listening_mask_mode?: string | null;
          max_audio_replays?: number | null;
          module_type?: string | null;
          pre_read_seconds?: number | null;
          show_result_immediately?: boolean | null;
          status?: string | null;
          student_id?: string | null;
          target_class_ids?: Json | null;
          teacher_id?: string | null;
          time_limit_minutes?: number | null;
          title?: string | null;
          track?: string | null;
          type?: string | null;
        };
        Relationships: [];
      };
      class_members: {
        Row: {
          class_id: string;
          id: string;
          joined_at: string;
          student_id: string;
        };
        Insert: {
          class_id?: string | null;
          id?: string | null;
          joined_at?: string | null;
          student_id?: string | null;
        };
        Update: {
          class_id?: string | null;
          id?: string | null;
          joined_at?: string | null;
          student_id?: string | null;
        };
        Relationships: [];
      };
      classes: {
        Row: {
          color: string;
          created_at: string;
          default_target_label: string | null;
          description: string | null;
          id: string;
          is_archived: boolean;
          name: string;
          primary_track: string;
          schedule_note: string | null;
          supported_tracks: string[];
          teacher_id: string;
        };
        Insert: {
          color?: string | null;
          created_at?: string | null;
          default_target_label?: string | null;
          description?: string | null;
          id?: string | null;
          is_archived?: boolean | null;
          name?: string | null;
          primary_track?: string | null;
          schedule_note?: string | null;
          supported_tracks?: string[] | null;
          teacher_id?: string | null;
        };
        Update: {
          color?: string | null;
          created_at?: string | null;
          default_target_label?: string | null;
          description?: string | null;
          id?: string | null;
          is_archived?: boolean | null;
          name?: string | null;
          primary_track?: string | null;
          schedule_note?: string | null;
          supported_tracks?: string[] | null;
          teacher_id?: string | null;
        };
        Relationships: [];
      };
      error_bank: {
        Row: {
          audio_script: string | null;
          auto_confidence: unknown | null;
          auto_tag_reason: string | null;
          auto_tags: Json;
          consecutive_correct_count: number;
          correct_option: string;
          created_at: string;
          diagnostic_evidence: Json | null;
          error_tags: string[];
          evidence_sentence: string | null;
          explanation: string;
          id: string;
          last_is_lucky_guess: boolean | null;
          last_review_verified_reason: boolean;
          last_selected_option: string | null;
          last_time_spent_seconds: number | null;
          mastered_at: string | null;
          mastery_threshold: number;
          options: Json;
          part: number;
          passage_text: string | null;
          primary_tag: string | null;
          question_id: string | null;
          question_text: string;
          resolved_at: string | null;
          review_pass_count: number;
          selected_option: string | null;
          self_practice_correct_count: number;
          source_label: string;
          status: string;
          student_id: string | null;
          sub_skill: string | null;
          tag_source: string;
          tag_verified: boolean;
          teacher_id: string;
          teacher_note: string;
          unlock_review_at: string | null;
          updated_at: string;
          verified_at: string | null;
          visual_chunks: Json;
          wrong_count: number;
        };
        Insert: {
          audio_script?: string | null;
          auto_confidence?: unknown | null;
          auto_tag_reason?: string | null;
          auto_tags?: Json | null;
          consecutive_correct_count?: number | null;
          correct_option?: string | null;
          created_at?: string | null;
          diagnostic_evidence?: Json | null;
          error_tags?: string[] | null;
          evidence_sentence?: string | null;
          explanation?: string | null;
          id?: string | null;
          last_is_lucky_guess?: boolean | null;
          last_review_verified_reason?: boolean | null;
          last_selected_option?: string | null;
          last_time_spent_seconds?: number | null;
          mastered_at?: string | null;
          mastery_threshold?: number | null;
          options?: Json | null;
          part?: number | null;
          passage_text?: string | null;
          primary_tag?: string | null;
          question_id?: string | null;
          question_text?: string | null;
          resolved_at?: string | null;
          review_pass_count?: number | null;
          selected_option?: string | null;
          self_practice_correct_count?: number | null;
          source_label?: string | null;
          status?: string | null;
          student_id?: string | null;
          sub_skill?: string | null;
          tag_source?: string | null;
          tag_verified?: boolean | null;
          teacher_id?: string | null;
          teacher_note?: string | null;
          unlock_review_at?: string | null;
          updated_at?: string | null;
          verified_at?: string | null;
          visual_chunks?: Json | null;
          wrong_count?: number | null;
        };
        Update: {
          audio_script?: string | null;
          auto_confidence?: unknown | null;
          auto_tag_reason?: string | null;
          auto_tags?: Json | null;
          consecutive_correct_count?: number | null;
          correct_option?: string | null;
          created_at?: string | null;
          diagnostic_evidence?: Json | null;
          error_tags?: string[] | null;
          evidence_sentence?: string | null;
          explanation?: string | null;
          id?: string | null;
          last_is_lucky_guess?: boolean | null;
          last_review_verified_reason?: boolean | null;
          last_selected_option?: string | null;
          last_time_spent_seconds?: number | null;
          mastered_at?: string | null;
          mastery_threshold?: number | null;
          options?: Json | null;
          part?: number | null;
          passage_text?: string | null;
          primary_tag?: string | null;
          question_id?: string | null;
          question_text?: string | null;
          resolved_at?: string | null;
          review_pass_count?: number | null;
          selected_option?: string | null;
          self_practice_correct_count?: number | null;
          source_label?: string | null;
          status?: string | null;
          student_id?: string | null;
          sub_skill?: string | null;
          tag_source?: string | null;
          tag_verified?: boolean | null;
          teacher_id?: string | null;
          teacher_note?: string | null;
          unlock_review_at?: string | null;
          updated_at?: string | null;
          verified_at?: string | null;
          visual_chunks?: Json | null;
          wrong_count?: number | null;
        };
        Relationships: [];
      };
      error_interventions: {
        Row: {
          code: string | null;
          created_at: string;
          error_bank_id: string | null;
          id: string;
          note: string | null;
          question_id: string | null;
          student_id: string;
          teacher_id: string;
          title: string;
        };
        Insert: {
          code?: string | null;
          created_at?: string | null;
          error_bank_id?: string | null;
          id?: string | null;
          note?: string | null;
          question_id?: string | null;
          student_id?: string | null;
          teacher_id?: string | null;
          title?: string | null;
        };
        Update: {
          code?: string | null;
          created_at?: string | null;
          error_bank_id?: string | null;
          id?: string | null;
          note?: string | null;
          question_id?: string | null;
          student_id?: string | null;
          teacher_id?: string | null;
          title?: string | null;
        };
        Relationships: [];
      };
      error_redo_tasks: {
        Row: {
          allow_student_toggle_mask: boolean | null;
          completed_at: string | null;
          created_at: string;
          due_at: string | null;
          id: string;
          items: Json;
          listening_mask_mode: string | null;
          require_evidence: boolean;
          score_correct: number;
          score_total: number;
          shuffle_options: boolean;
          student_answers: Json;
          student_id: string;
          teacher_id: string | null;
          teacher_note: string | null;
          teacher_reviewed_at: string | null;
          title: string;
          track: string;
          updated_at: string;
          workflow_status: string;
        };
        Insert: {
          allow_student_toggle_mask?: boolean | null;
          completed_at?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          items?: Json | null;
          listening_mask_mode?: string | null;
          require_evidence?: boolean | null;
          score_correct?: number | null;
          score_total?: number | null;
          shuffle_options?: boolean | null;
          student_answers?: Json | null;
          student_id?: string | null;
          teacher_id?: string | null;
          teacher_note?: string | null;
          teacher_reviewed_at?: string | null;
          title?: string | null;
          track?: string | null;
          updated_at?: string | null;
          workflow_status?: string | null;
        };
        Update: {
          allow_student_toggle_mask?: boolean | null;
          completed_at?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          items?: Json | null;
          listening_mask_mode?: string | null;
          require_evidence?: boolean | null;
          score_correct?: number | null;
          score_total?: number | null;
          shuffle_options?: boolean | null;
          student_answers?: Json | null;
          student_id?: string | null;
          teacher_id?: string | null;
          teacher_note?: string | null;
          teacher_reviewed_at?: string | null;
          title?: string | null;
          track?: string | null;
          updated_at?: string | null;
          workflow_status?: string | null;
        };
        Relationships: [];
      };
      listening_redo_submissions: {
        Row: {
          completed_count: number;
          id: string;
          item_progress: Json;
          redo_task_id: string | null;
          student_id: string | null;
          submitted_at: string | null;
          teacher_reviewed_at: string | null;
          total_count: number;
          updated_at: string;
        };
        Insert: {
          completed_count?: number | null;
          id?: string | null;
          item_progress?: Json | null;
          redo_task_id?: string | null;
          student_id?: string | null;
          submitted_at?: string | null;
          teacher_reviewed_at?: string | null;
          total_count?: number | null;
          updated_at?: string | null;
        };
        Update: {
          completed_count?: number | null;
          id?: string | null;
          item_progress?: Json | null;
          redo_task_id?: string | null;
          student_id?: string | null;
          submitted_at?: string | null;
          teacher_reviewed_at?: string | null;
          total_count?: number | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      listening_redo_tasks: {
        Row: {
          allow_student_toggle_mask: boolean | null;
          completed_at: string | null;
          created_at: string;
          due_at: string | null;
          id: string;
          items: Json;
          listening_mask_mode: string | null;
          max_hint_ratio: number;
          source_assignment_id: string | null;
          source_submission_id: string | null;
          student_id: string | null;
          teacher_id: string | null;
          teacher_note: string | null;
          title: string;
          track: string;
          workflow_status: string;
        };
        Insert: {
          allow_student_toggle_mask?: boolean | null;
          completed_at?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          items?: Json | null;
          listening_mask_mode?: string | null;
          max_hint_ratio?: number | null;
          source_assignment_id?: string | null;
          source_submission_id?: string | null;
          student_id?: string | null;
          teacher_id?: string | null;
          teacher_note?: string | null;
          title?: string | null;
          track?: string | null;
          workflow_status?: string | null;
        };
        Update: {
          allow_student_toggle_mask?: boolean | null;
          completed_at?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          items?: Json | null;
          listening_mask_mode?: string | null;
          max_hint_ratio?: number | null;
          source_assignment_id?: string | null;
          source_submission_id?: string | null;
          student_id?: string | null;
          teacher_id?: string | null;
          teacher_note?: string | null;
          title?: string | null;
          track?: string | null;
          workflow_status?: string | null;
        };
        Relationships: [];
      };
      pin_auth_rate_limits: {
        Row: {
          blocked_until: string | null;
          fail_count: number;
          ip_hash: string;
          rate_key: string;
          scope: string;
          updated_at: string;
          window_started_at: string;
        };
        Insert: {
          blocked_until?: string | null;
          fail_count?: number | null;
          ip_hash?: string | null;
          rate_key?: string | null;
          scope?: string | null;
          updated_at?: string | null;
          window_started_at?: string | null;
        };
        Update: {
          blocked_until?: string | null;
          fail_count?: number | null;
          ip_hash?: string | null;
          rate_key?: string | null;
          scope?: string | null;
          updated_at?: string | null;
          window_started_at?: string | null;
        };
        Relationships: [];
      };
      question_issue_reports: {
        Row: {
          container_id: string | null;
          container_title: string;
          context_snapshot: Json;
          created_at: string;
          id: string;
          issue_category: string;
          item_id: string | null;
          item_label: string;
          message: string;
          module_type: string;
          resolved_at: string | null;
          status: string;
          student_id: string | null;
          student_name: string;
          teacher_id: string | null;
          teacher_reply: string | null;
        };
        Insert: {
          container_id?: string | null;
          container_title?: string | null;
          context_snapshot?: Json | null;
          created_at?: string | null;
          id?: string | null;
          issue_category?: string | null;
          item_id?: string | null;
          item_label?: string | null;
          message?: string | null;
          module_type?: string | null;
          resolved_at?: string | null;
          status?: string | null;
          student_id?: string | null;
          student_name?: string | null;
          teacher_id?: string | null;
          teacher_reply?: string | null;
        };
        Update: {
          container_id?: string | null;
          container_title?: string | null;
          context_snapshot?: Json | null;
          created_at?: string | null;
          id?: string | null;
          issue_category?: string | null;
          item_id?: string | null;
          item_label?: string | null;
          message?: string | null;
          module_type?: string | null;
          resolved_at?: string | null;
          status?: string | null;
          student_id?: string | null;
          student_name?: string | null;
          teacher_id?: string | null;
          teacher_reply?: string | null;
        };
        Relationships: [];
      };
      questions: {
        Row: {
          accepted_answers: Json;
          assignment_id: string;
          audio_script: string | null;
          audio_url: string | null;
          chunk_highlights: Json;
          correct_option: string;
          evidence_sentence: string | null;
          explanation: string;
          group_id: string | null;
          id: string;
          options: Json;
          order_index: number;
          part: number;
          passage_text: string | null;
          question_format: string;
          question_text: string;
          shared_options_pool: Json | null;
          skill_section: string | null;
          source_label: string;
          target_tags: string[];
          word_limit_rule: string | null;
        };
        Insert: {
          accepted_answers?: Json | null;
          assignment_id?: string | null;
          audio_script?: string | null;
          audio_url?: string | null;
          chunk_highlights?: Json | null;
          correct_option?: string | null;
          evidence_sentence?: string | null;
          explanation?: string | null;
          group_id?: string | null;
          id?: string | null;
          options?: Json | null;
          order_index?: number | null;
          part?: number | null;
          passage_text?: string | null;
          question_format?: string | null;
          question_text?: string | null;
          shared_options_pool?: Json | null;
          skill_section?: string | null;
          source_label?: string | null;
          target_tags?: string[] | null;
          word_limit_rule?: string | null;
        };
        Update: {
          accepted_answers?: Json | null;
          assignment_id?: string | null;
          audio_script?: string | null;
          audio_url?: string | null;
          chunk_highlights?: Json | null;
          correct_option?: string | null;
          evidence_sentence?: string | null;
          explanation?: string | null;
          group_id?: string | null;
          id?: string | null;
          options?: Json | null;
          order_index?: number | null;
          part?: number | null;
          passage_text?: string | null;
          question_format?: string | null;
          question_text?: string | null;
          shared_options_pool?: Json | null;
          skill_section?: string | null;
          source_label?: string | null;
          target_tags?: string[] | null;
          word_limit_rule?: string | null;
        };
        Relationships: [];
      };
      reading_activities: {
        Row: {
          allow_student_reference: boolean;
          answer_key: Json | null;
          id: string;
          instruction: string;
          item_explanations: Json;
          payload: Json;
          possible_answers: Json | null;
          section_id: string;
          sort_order: number;
          teacher_reference: string | null;
          title: string | null;
        };
        Insert: {
          allow_student_reference?: boolean | null;
          answer_key?: Json | null;
          id?: string | null;
          instruction?: string | null;
          item_explanations?: Json | null;
          payload?: Json | null;
          possible_answers?: Json | null;
          section_id?: string | null;
          sort_order?: number | null;
          teacher_reference?: string | null;
          title?: string | null;
        };
        Update: {
          allow_student_reference?: boolean | null;
          answer_key?: Json | null;
          id?: string | null;
          instruction?: string | null;
          item_explanations?: Json | null;
          payload?: Json | null;
          possible_answers?: Json | null;
          section_id?: string | null;
          sort_order?: number | null;
          teacher_reference?: string | null;
          title?: string | null;
        };
        Relationships: [];
      };
      reading_books: {
        Row: {
          assigned_student_ids: Json | null;
          cover_url: string | null;
          created_at: string | null;
          description: string | null;
          id: string;
          level: string | null;
          show_answers_after_submit: boolean;
          status: string;
          teacher_id: string | null;
          title: string;
        };
        Insert: {
          assigned_student_ids?: Json | null;
          cover_url?: string | null;
          created_at?: string | null;
          description?: string | null;
          id?: string | null;
          level?: string | null;
          show_answers_after_submit?: boolean | null;
          status?: string | null;
          teacher_id?: string | null;
          title?: string | null;
        };
        Update: {
          assigned_student_ids?: Json | null;
          cover_url?: string | null;
          created_at?: string | null;
          description?: string | null;
          id?: string | null;
          level?: string | null;
          show_answers_after_submit?: boolean | null;
          status?: string | null;
          teacher_id?: string | null;
          title?: string | null;
        };
        Relationships: [];
      };
      reading_sections: {
        Row: {
          book_id: string;
          content_markdown: string | null;
          id: string;
          is_unlocked: boolean;
          sort_order: number;
          title: string;
          word_count: number;
        };
        Insert: {
          book_id?: string | null;
          content_markdown?: string | null;
          id?: string | null;
          is_unlocked?: boolean | null;
          sort_order?: number | null;
          title?: string | null;
          word_count?: number | null;
        };
        Update: {
          book_id?: string | null;
          content_markdown?: string | null;
          id?: string | null;
          is_unlocked?: boolean | null;
          sort_order?: number | null;
          title?: string | null;
          word_count?: number | null;
        };
        Relationships: [];
      };
      reading_submissions: {
        Row: {
          answers: Json;
          auto_score: number | null;
          auto_total: number | null;
          book_id: string;
          grading_status: string;
          id: string;
          manual_evaluations: Json;
          reading_duration_seconds: number;
          reading_wpm: number;
          reviewed_at: string | null;
          section_id: string;
          student_id: string;
          submitted_at: string | null;
          teacher_feedback: string | null;
          teacher_item_notes: Json | null;
          teacher_reviewed_at: string | null;
          time_spent_seconds: number | null;
          updated_at: string | null;
        };
        Insert: {
          answers?: Json | null;
          auto_score?: number | null;
          auto_total?: number | null;
          book_id?: string | null;
          grading_status?: string | null;
          id?: string | null;
          manual_evaluations?: Json | null;
          reading_duration_seconds?: number | null;
          reading_wpm?: number | null;
          reviewed_at?: string | null;
          section_id?: string | null;
          student_id?: string | null;
          submitted_at?: string | null;
          teacher_feedback?: string | null;
          teacher_item_notes?: Json | null;
          teacher_reviewed_at?: string | null;
          time_spent_seconds?: number | null;
          updated_at?: string | null;
        };
        Update: {
          answers?: Json | null;
          auto_score?: number | null;
          auto_total?: number | null;
          book_id?: string | null;
          grading_status?: string | null;
          id?: string | null;
          manual_evaluations?: Json | null;
          reading_duration_seconds?: number | null;
          reading_wpm?: number | null;
          reviewed_at?: string | null;
          section_id?: string | null;
          student_id?: string | null;
          submitted_at?: string | null;
          teacher_feedback?: string | null;
          teacher_item_notes?: Json | null;
          teacher_reviewed_at?: string | null;
          time_spent_seconds?: number | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      score_checkpoints: {
        Row: {
          created_at: string;
          id: string;
          label: string;
          listening: number;
          note: string | null;
          reading: number;
          recorded_at: string;
          student_id: string;
          teacher_id: string;
        };
        Insert: {
          created_at?: string | null;
          id?: string | null;
          label?: string | null;
          listening?: number | null;
          note?: string | null;
          reading?: number | null;
          recorded_at?: string | null;
          student_id?: string | null;
          teacher_id?: string | null;
        };
        Update: {
          created_at?: string | null;
          id?: string | null;
          label?: string | null;
          listening?: number | null;
          note?: string | null;
          reading?: number | null;
          recorded_at?: string | null;
          student_id?: string | null;
          teacher_id?: string | null;
        };
        Relationships: [];
      };
      speaking_submissions: {
        Row: {
          attempts: Json;
          graded_at: string | null;
          id: string;
          latest_recording_url: string | null;
          latest_submitted_at: string | null;
          model_answer_upgrade: string | null;
          rubric_scores: Json;
          student_id: string;
          task_id: string;
          teacher_overall_feedback: string;
          timestamp_notes: Json;
          updated_at: string;
        };
        Insert: {
          attempts?: Json | null;
          graded_at?: string | null;
          id?: string | null;
          latest_recording_url?: string | null;
          latest_submitted_at?: string | null;
          model_answer_upgrade?: string | null;
          rubric_scores?: Json | null;
          student_id?: string | null;
          task_id?: string | null;
          teacher_overall_feedback?: string | null;
          timestamp_notes?: Json | null;
          updated_at?: string | null;
        };
        Update: {
          attempts?: Json | null;
          graded_at?: string | null;
          id?: string | null;
          latest_recording_url?: string | null;
          latest_submitted_at?: string | null;
          model_answer_upgrade?: string | null;
          rubric_scores?: Json | null;
          student_id?: string | null;
          task_id?: string | null;
          teacher_overall_feedback?: string | null;
          timestamp_notes?: Json | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      speaking_tasks: {
        Row: {
          assigned_student_ids: Json;
          created_at: string;
          due_at: string | null;
          external_practice_tool_url: string | null;
          id: string;
          model_audio_url: string | null;
          prep_seconds: number;
          prompts: Json;
          reference_script: string | null;
          show_script_before_submit: boolean;
          speaking_seconds: number;
          status: string;
          target_class_ids: Json;
          target_vocab_phrases: Json;
          teacher_id: string;
          title: string;
          track: string;
        };
        Insert: {
          assigned_student_ids?: Json | null;
          created_at?: string | null;
          due_at?: string | null;
          external_practice_tool_url?: string | null;
          id?: string | null;
          model_audio_url?: string | null;
          prep_seconds?: number | null;
          prompts?: Json | null;
          reference_script?: string | null;
          show_script_before_submit?: boolean | null;
          speaking_seconds?: number | null;
          status?: string | null;
          target_class_ids?: Json | null;
          target_vocab_phrases?: Json | null;
          teacher_id?: string | null;
          title?: string | null;
          track?: string | null;
        };
        Update: {
          assigned_student_ids?: Json | null;
          created_at?: string | null;
          due_at?: string | null;
          external_practice_tool_url?: string | null;
          id?: string | null;
          model_audio_url?: string | null;
          prep_seconds?: number | null;
          prompts?: Json | null;
          reference_script?: string | null;
          show_script_before_submit?: boolean | null;
          speaking_seconds?: number | null;
          status?: string | null;
          target_class_ids?: Json | null;
          target_vocab_phrases?: Json | null;
          teacher_id?: string | null;
          title?: string | null;
          track?: string | null;
        };
        Relationships: [];
      };
      speed_reading_attempts: {
        Row: {
          comprehension_correct: number;
          comprehension_pct: number;
          comprehension_total: number;
          created_at: string;
          id: string;
          is_suspicious_wpm: boolean;
          pacer_max_wpm: number | null;
          reading_seconds: number | null;
          scan_avg_seconds: number;
          scan_correct: number;
          scan_total: number;
          student_id: string;
          tab_switch_count: number;
          task_id: string;
          teacher_reviewed_at: string | null;
          wpm_score: number | null;
        };
        Insert: {
          comprehension_correct?: number | null;
          comprehension_pct?: number | null;
          comprehension_total?: number | null;
          created_at?: string | null;
          id?: string | null;
          is_suspicious_wpm?: boolean | null;
          pacer_max_wpm?: number | null;
          reading_seconds?: number | null;
          scan_avg_seconds?: number | null;
          scan_correct?: number | null;
          scan_total?: number | null;
          student_id?: string | null;
          tab_switch_count?: number | null;
          task_id?: string | null;
          teacher_reviewed_at?: string | null;
          wpm_score?: number | null;
        };
        Update: {
          comprehension_correct?: number | null;
          comprehension_pct?: number | null;
          comprehension_total?: number | null;
          created_at?: string | null;
          id?: string | null;
          is_suspicious_wpm?: boolean | null;
          pacer_max_wpm?: number | null;
          reading_seconds?: number | null;
          scan_avg_seconds?: number | null;
          scan_correct?: number | null;
          scan_total?: number | null;
          student_id?: string | null;
          tab_switch_count?: number | null;
          task_id?: string | null;
          teacher_reviewed_at?: string | null;
          wpm_score?: number | null;
        };
        Relationships: [];
      };
      speed_reading_submissions: {
        Row: {
          teacher_reviewed_at: string | null;
        };
        Insert: {
          teacher_reviewed_at?: string | null;
        };
        Update: {
          teacher_reviewed_at?: string | null;
        };
        Relationships: [];
      };
      speed_reading_tasks: {
        Row: {
          allow_self_practice: boolean;
          assigned_student_ids: Json;
          comprehension_questions: Json;
          created_at: string;
          custom_chunks: Json | null;
          due_at: string | null;
          enabled_modes: Json;
          id: string;
          pacer_config: Json;
          passage_text: string;
          scan_items: Json;
          target_class_ids: Json;
          teacher_id: string;
          title: string;
          topic: string;
          word_count: number;
        };
        Insert: {
          allow_self_practice?: boolean | null;
          assigned_student_ids?: Json | null;
          comprehension_questions?: Json | null;
          created_at?: string | null;
          custom_chunks?: Json | null;
          due_at?: string | null;
          enabled_modes?: Json | null;
          id?: string | null;
          pacer_config?: Json | null;
          passage_text?: string | null;
          scan_items?: Json | null;
          target_class_ids?: Json | null;
          teacher_id?: string | null;
          title?: string | null;
          topic?: string | null;
          word_count?: number | null;
        };
        Update: {
          allow_self_practice?: boolean | null;
          assigned_student_ids?: Json | null;
          comprehension_questions?: Json | null;
          created_at?: string | null;
          custom_chunks?: Json | null;
          due_at?: string | null;
          enabled_modes?: Json | null;
          id?: string | null;
          pacer_config?: Json | null;
          passage_text?: string | null;
          scan_items?: Json | null;
          target_class_ids?: Json | null;
          teacher_id?: string | null;
          title?: string | null;
          topic?: string | null;
          word_count?: number | null;
        };
        Relationships: [];
      };
      structure_clinic_submissions: {
        Row: {
          anti_cheat_telemetry: Json;
          clinic_id: string;
          concept_check_passed: boolean;
          graded_at: string | null;
          guided_answers: Json;
          guided_score_correct: number;
          guided_score_total: number;
          id: string;
          sentence_corrections: Json | null;
          student_id: string;
          student_sentences: Json;
          submitted_at: string | null;
          teacher_feedback: string | null;
          updated_at: string;
          workflow_status: string;
        };
        Insert: {
          anti_cheat_telemetry?: Json | null;
          clinic_id?: string | null;
          concept_check_passed?: boolean | null;
          graded_at?: string | null;
          guided_answers?: Json | null;
          guided_score_correct?: number | null;
          guided_score_total?: number | null;
          id?: string | null;
          sentence_corrections?: Json | null;
          student_id?: string | null;
          student_sentences?: Json | null;
          submitted_at?: string | null;
          teacher_feedback?: string | null;
          updated_at?: string | null;
          workflow_status?: string | null;
        };
        Update: {
          anti_cheat_telemetry?: Json | null;
          clinic_id?: string | null;
          concept_check_passed?: boolean | null;
          graded_at?: string | null;
          guided_answers?: Json | null;
          guided_score_correct?: number | null;
          guided_score_total?: number | null;
          id?: string | null;
          sentence_corrections?: Json | null;
          student_id?: string | null;
          student_sentences?: Json | null;
          submitted_at?: string | null;
          teacher_feedback?: string | null;
          updated_at?: string | null;
          workflow_status?: string | null;
        };
        Relationships: [];
      };
      structure_clinics: {
        Row: {
          assigned_student_ids: Json;
          cefr_or_band: string;
          created_at: string;
          due_at: string | null;
          id: string;
          practice_steps: Json;
          status: string;
          student_personal_notes: Json;
          target_class_ids: Json;
          target_structure: string;
          teacher_id: string | null;
          teacher_personal_note: string | null;
          theory_guide: Json;
          title: string;
          track: string;
          trap_rules: Json;
          updated_at: string;
        };
        Insert: {
          assigned_student_ids?: Json | null;
          cefr_or_band?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          practice_steps?: Json | null;
          status?: string | null;
          student_personal_notes?: Json | null;
          target_class_ids?: Json | null;
          target_structure?: string | null;
          teacher_id?: string | null;
          teacher_personal_note?: string | null;
          theory_guide?: Json | null;
          title?: string | null;
          track?: string | null;
          trap_rules?: Json | null;
          updated_at?: string | null;
        };
        Update: {
          assigned_student_ids?: Json | null;
          cefr_or_band?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          practice_steps?: Json | null;
          status?: string | null;
          student_personal_notes?: Json | null;
          target_class_ids?: Json | null;
          target_structure?: string | null;
          teacher_id?: string | null;
          teacher_personal_note?: string | null;
          theory_guide?: Json | null;
          title?: string | null;
          track?: string | null;
          trap_rules?: Json | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      student_feedback_notifications: {
        Row: {
          acknowledged_at: string | null;
          container_id: string | null;
          created_at: string;
          id: string;
          requires_redo: boolean;
          section_key: string | null;
          seen_at: string | null;
          sent_at: string;
          source_id: string;
          student_followup_note: string | null;
          student_id: string;
          student_reaction: string | null;
          summary_preview: string;
          teacher_id: string | null;
          teacher_seen_followup_at: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          acknowledged_at?: string | null;
          container_id?: string | null;
          created_at?: string | null;
          id?: string | null;
          requires_redo?: boolean | null;
          section_key?: string | null;
          seen_at?: string | null;
          sent_at?: string | null;
          source_id?: string | null;
          student_followup_note?: string | null;
          student_id?: string | null;
          student_reaction?: string | null;
          summary_preview?: string | null;
          teacher_id?: string | null;
          teacher_seen_followup_at?: string | null;
          title?: string | null;
          updated_at?: string | null;
        };
        Update: {
          acknowledged_at?: string | null;
          container_id?: string | null;
          created_at?: string | null;
          id?: string | null;
          requires_redo?: boolean | null;
          section_key?: string | null;
          seen_at?: string | null;
          sent_at?: string | null;
          source_id?: string | null;
          student_followup_note?: string | null;
          student_id?: string | null;
          student_reaction?: string | null;
          summary_preview?: string | null;
          teacher_id?: string | null;
          teacher_seen_followup_at?: string | null;
          title?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      student_score_checkpoints: {
        Row: {
          checkpoint_type: string;
          id: string;
          is_official_full_test: boolean;
          listening_score: number;
          lucky_guess_rate: number | null;
          note: string | null;
          reading_score: number;
          recorded_at: string;
          session_number: number | null;
          student_id: string;
          title: string;
          total_score: number | null;
        };
        Insert: {
          checkpoint_type?: string | null;
          id?: string | null;
          is_official_full_test?: boolean | null;
          listening_score?: number | null;
          lucky_guess_rate?: number | null;
          note?: string | null;
          reading_score?: number | null;
          recorded_at?: string | null;
          session_number?: number | null;
          student_id?: string | null;
          title?: string | null;
          total_score?: number | null;
        };
        Update: {
          checkpoint_type?: string | null;
          id?: string | null;
          is_official_full_test?: boolean | null;
          listening_score?: number | null;
          lucky_guess_rate?: number | null;
          note?: string | null;
          reading_score?: number | null;
          recorded_at?: string | null;
          session_number?: number | null;
          student_id?: string | null;
          title?: string | null;
          total_score?: number | null;
        };
        Relationships: [];
      };
      student_sessions: {
        Row: {
          created_at: string;
          expires_at: string;
          id: string;
          last_seen_at: string;
          revoked_at: string | null;
          student_id: string | null;
          token_hash: string | null;
        };
        Insert: {
          created_at?: string | null;
          expires_at?: string | null;
          id?: string | null;
          last_seen_at?: string | null;
          revoked_at?: string | null;
          student_id?: string | null;
          token_hash?: string | null;
        };
        Update: {
          created_at?: string | null;
          expires_at?: string | null;
          id?: string | null;
          last_seen_at?: string | null;
          revoked_at?: string | null;
          student_id?: string | null;
          token_hash?: string | null;
        };
        Relationships: [];
      };
      student_tag_attempts: {
        Row: {
          assignment_id: string | null;
          attempt_date: string;
          attempted_at: string;
          audio_replay_count: number;
          id: string;
          is_correct: boolean;
          is_interleaved: boolean;
          is_lucky_guess: boolean;
          is_unseen: boolean;
          meets_cbt_threshold: boolean;
          part: number | null;
          question_id: string | null;
          student_id: string;
          submission_id: string | null;
          tag_id: string;
          teacher_id: string;
          time_spent_seconds: number;
        };
        Insert: {
          assignment_id?: string | null;
          attempt_date?: string | null;
          attempted_at?: string | null;
          audio_replay_count?: number | null;
          id?: string | null;
          is_correct?: boolean | null;
          is_interleaved?: boolean | null;
          is_lucky_guess?: boolean | null;
          is_unseen?: boolean | null;
          meets_cbt_threshold?: boolean | null;
          part?: number | null;
          question_id?: string | null;
          student_id?: string | null;
          submission_id?: string | null;
          tag_id?: string | null;
          teacher_id?: string | null;
          time_spent_seconds?: number | null;
        };
        Update: {
          assignment_id?: string | null;
          attempt_date?: string | null;
          attempted_at?: string | null;
          audio_replay_count?: number | null;
          id?: string | null;
          is_correct?: boolean | null;
          is_interleaved?: boolean | null;
          is_lucky_guess?: boolean | null;
          is_unseen?: boolean | null;
          meets_cbt_threshold?: boolean | null;
          part?: number | null;
          question_id?: string | null;
          student_id?: string | null;
          submission_id?: string | null;
          tag_id?: string | null;
          teacher_id?: string | null;
          time_spent_seconds?: number | null;
        };
        Relationships: [];
      };
      student_tag_mastery: {
        Row: {
          id: string;
          mastered_at: string | null;
          recent_unseen_accuracy: unknown | null;
          relapse_count: number;
          relapsed_at: string | null;
          resolved_old_errors: number;
          status: string;
          student_id: string;
          tag_id: string;
          teacher_id: string;
          total_old_errors: number;
          transfer_distinct_days: number;
          transfer_valid_passes: number;
          updated_at: string;
        };
        Insert: {
          id?: string | null;
          mastered_at?: string | null;
          recent_unseen_accuracy?: unknown | null;
          relapse_count?: number | null;
          relapsed_at?: string | null;
          resolved_old_errors?: number | null;
          status?: string | null;
          student_id?: string | null;
          tag_id?: string | null;
          teacher_id?: string | null;
          total_old_errors?: number | null;
          transfer_distinct_days?: number | null;
          transfer_valid_passes?: number | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string | null;
          mastered_at?: string | null;
          recent_unseen_accuracy?: unknown | null;
          relapse_count?: number | null;
          relapsed_at?: string | null;
          resolved_old_errors?: number | null;
          status?: string | null;
          student_id?: string | null;
          tag_id?: string | null;
          teacher_id?: string | null;
          total_old_errors?: number | null;
          transfer_distinct_days?: number | null;
          transfer_valid_passes?: number | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      students: {
        Row: {
          active_tracks: string[];
          baseline_listening: number;
          baseline_reading: number;
          baseline_scores: Json;
          buffer_target_score: number | null;
          completed_sessions: number;
          created_at: string;
          current_listening: number;
          current_reading: number;
          current_scores: Json;
          id: string;
          is_demo_account: boolean;
          is_test_student: boolean;
          name: string;
          pin_code: string;
          target_listening: number;
          target_reading: number;
          target_score: number;
          teacher_id: string;
          total_sessions: number;
          track_targets: Json;
          vocab_goal_count: number;
          vocab_study_direction: string;
        };
        Insert: {
          active_tracks?: string[] | null;
          baseline_listening?: number | null;
          baseline_reading?: number | null;
          baseline_scores?: Json | null;
          buffer_target_score?: number | null;
          completed_sessions?: number | null;
          created_at?: string | null;
          current_listening?: number | null;
          current_reading?: number | null;
          current_scores?: Json | null;
          id?: string | null;
          is_demo_account?: boolean | null;
          is_test_student?: boolean | null;
          name?: string | null;
          pin_code?: string | null;
          target_listening?: number | null;
          target_reading?: number | null;
          target_score?: number | null;
          teacher_id?: string | null;
          total_sessions?: number | null;
          track_targets?: Json | null;
          vocab_goal_count?: number | null;
          vocab_study_direction?: string | null;
        };
        Update: {
          active_tracks?: string[] | null;
          baseline_listening?: number | null;
          baseline_reading?: number | null;
          baseline_scores?: Json | null;
          buffer_target_score?: number | null;
          completed_sessions?: number | null;
          created_at?: string | null;
          current_listening?: number | null;
          current_reading?: number | null;
          current_scores?: Json | null;
          id?: string | null;
          is_demo_account?: boolean | null;
          is_test_student?: boolean | null;
          name?: string | null;
          pin_code?: string | null;
          target_listening?: number | null;
          target_reading?: number | null;
          target_score?: number | null;
          teacher_id?: string | null;
          total_sessions?: number | null;
          track_targets?: Json | null;
          vocab_goal_count?: number | null;
          vocab_study_direction?: string | null;
        };
        Relationships: [];
      };
      submission_answers: {
        Row: {
          answer_change_count: number;
          audio_replay_count: number;
          id: string;
          initial_option: string | null;
          is_correct: boolean;
          is_lucky_guess: boolean;
          multi_selected_options: Json | null;
          question_id: string;
          selected_option: string | null;
          submission_id: string;
          text_answer: string | null;
          time_spent_seconds: number;
        };
        Insert: {
          answer_change_count?: number | null;
          audio_replay_count?: number | null;
          id?: string | null;
          initial_option?: string | null;
          is_correct?: boolean | null;
          is_lucky_guess?: boolean | null;
          multi_selected_options?: Json | null;
          question_id?: string | null;
          selected_option?: string | null;
          submission_id?: string | null;
          text_answer?: string | null;
          time_spent_seconds?: number | null;
        };
        Update: {
          answer_change_count?: number | null;
          audio_replay_count?: number | null;
          id?: string | null;
          initial_option?: string | null;
          is_correct?: boolean | null;
          is_lucky_guess?: boolean | null;
          multi_selected_options?: Json | null;
          question_id?: string | null;
          selected_option?: string | null;
          submission_id?: string | null;
          text_answer?: string | null;
          time_spent_seconds?: number | null;
        };
        Relationships: [];
      };
      submissions: {
        Row: {
          assignment_id: string;
          client_attempt_id: string | null;
          id: string;
          redo_note: string | null;
          scaled_score: unknown | null;
          score_correct: number;
          score_scale_type: string;
          score_total: number;
          section_breakdown: Json;
          started_at: string;
          status: string;
          student_id: string;
          submitted_at: string;
          tab_switch_count: number;
          teacher_feedback: string | null;
          teacher_reviewed_at: string | null;
          time_log_by_part: Json;
          total_seconds: number;
        };
        Insert: {
          assignment_id?: string | null;
          client_attempt_id?: string | null;
          id?: string | null;
          redo_note?: string | null;
          scaled_score?: unknown | null;
          score_correct?: number | null;
          score_scale_type?: string | null;
          score_total?: number | null;
          section_breakdown?: Json | null;
          started_at?: string | null;
          status?: string | null;
          student_id?: string | null;
          submitted_at?: string | null;
          tab_switch_count?: number | null;
          teacher_feedback?: string | null;
          teacher_reviewed_at?: string | null;
          time_log_by_part?: Json | null;
          total_seconds?: number | null;
        };
        Update: {
          assignment_id?: string | null;
          client_attempt_id?: string | null;
          id?: string | null;
          redo_note?: string | null;
          scaled_score?: unknown | null;
          score_correct?: number | null;
          score_scale_type?: string | null;
          score_total?: number | null;
          section_breakdown?: Json | null;
          started_at?: string | null;
          status?: string | null;
          student_id?: string | null;
          submitted_at?: string | null;
          tab_switch_count?: number | null;
          teacher_feedback?: string | null;
          teacher_reviewed_at?: string | null;
          time_log_by_part?: Json | null;
          total_seconds?: number | null;
        };
        Relationships: [];
      };
      teacher_pedagogy_settings: {
        Row: {
          mastery_streak_threshold: number;
          teacher_id: string;
          updated_at: string;
        };
        Insert: {
          mastery_streak_threshold?: number | null;
          teacher_id?: string | null;
          updated_at?: string | null;
        };
        Update: {
          mastery_streak_threshold?: number | null;
          teacher_id?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      vocab_cards: {
        Row: {
          cohort: string;
          common_trap_meaning: string;
          contributor_name: string | null;
          created_at: string;
          created_by_student_id: string | null;
          en_to_vi_correct: number;
          en_to_vi_wrong: number;
          example_sentence: string;
          id: string;
          is_shared: boolean;
          last_review_direction: string | null;
          last_reviewed_at: string | null;
          library_id: string | null;
          mastery_level: number;
          media_type: string | null;
          media_url: string | null;
          next_review_at: string;
          part_of_speech: string;
          requested_by: string;
          source_label: string;
          status: string;
          student_id: string;
          student_note: string | null;
          teacher_id: string;
          toeic_meaning: string;
          vi_to_en_correct: number;
          vi_to_en_wrong: number;
          word: string;
        };
        Insert: {
          cohort?: string | null;
          common_trap_meaning?: string | null;
          contributor_name?: string | null;
          created_at?: string | null;
          created_by_student_id?: string | null;
          en_to_vi_correct?: number | null;
          en_to_vi_wrong?: number | null;
          example_sentence?: string | null;
          id?: string | null;
          is_shared?: boolean | null;
          last_review_direction?: string | null;
          last_reviewed_at?: string | null;
          library_id?: string | null;
          mastery_level?: number | null;
          media_type?: string | null;
          media_url?: string | null;
          next_review_at?: string | null;
          part_of_speech?: string | null;
          requested_by?: string | null;
          source_label?: string | null;
          status?: string | null;
          student_id?: string | null;
          student_note?: string | null;
          teacher_id?: string | null;
          toeic_meaning?: string | null;
          vi_to_en_correct?: number | null;
          vi_to_en_wrong?: number | null;
          word?: string | null;
        };
        Update: {
          cohort?: string | null;
          common_trap_meaning?: string | null;
          contributor_name?: string | null;
          created_at?: string | null;
          created_by_student_id?: string | null;
          en_to_vi_correct?: number | null;
          en_to_vi_wrong?: number | null;
          example_sentence?: string | null;
          id?: string | null;
          is_shared?: boolean | null;
          last_review_direction?: string | null;
          last_reviewed_at?: string | null;
          library_id?: string | null;
          mastery_level?: number | null;
          media_type?: string | null;
          media_url?: string | null;
          next_review_at?: string | null;
          part_of_speech?: string | null;
          requested_by?: string | null;
          source_label?: string | null;
          status?: string | null;
          student_id?: string | null;
          student_note?: string | null;
          teacher_id?: string | null;
          toeic_meaning?: string | null;
          vi_to_en_correct?: number | null;
          vi_to_en_wrong?: number | null;
          word?: string | null;
        };
        Relationships: [];
      };
      vocab_game_sessions: {
        Row: {
          accuracy: number | null;
          duration_seconds: number;
          game_type: string;
          id: string;
          missed_words: Json | null;
          played_at: string;
          score: number;
          student_id: string;
        };
        Insert: {
          accuracy?: number | null;
          duration_seconds?: number | null;
          game_type?: string | null;
          id?: string | null;
          missed_words?: Json | null;
          played_at?: string | null;
          score?: number | null;
          student_id?: string | null;
        };
        Update: {
          accuracy?: number | null;
          duration_seconds?: number | null;
          game_type?: string | null;
          id?: string | null;
          missed_words?: Json | null;
          played_at?: string | null;
          score?: number | null;
          student_id?: string | null;
        };
        Relationships: [];
      };
      vocab_library: {
        Row: {
          common_trap_meaning: string | null;
          contributor_name: string | null;
          created_at: string | null;
          created_by_student_id: string | null;
          example_sentence: string | null;
          id: string;
          is_shared: boolean;
          media_type: string | null;
          media_url: string | null;
          part_of_speech: string | null;
          tags: Json | null;
          toeic_meaning: string;
          updated_at: string | null;
          word: string;
          word_normalized: string | null;
        };
        Insert: {
          common_trap_meaning?: string | null;
          contributor_name?: string | null;
          created_at?: string | null;
          created_by_student_id?: string | null;
          example_sentence?: string | null;
          id?: string | null;
          is_shared?: boolean | null;
          media_type?: string | null;
          media_url?: string | null;
          part_of_speech?: string | null;
          tags?: Json | null;
          toeic_meaning?: string | null;
          updated_at?: string | null;
          word?: string | null;
          word_normalized?: string | null;
        };
        Update: {
          common_trap_meaning?: string | null;
          contributor_name?: string | null;
          created_at?: string | null;
          created_by_student_id?: string | null;
          example_sentence?: string | null;
          id?: string | null;
          is_shared?: boolean | null;
          media_type?: string | null;
          media_url?: string | null;
          part_of_speech?: string | null;
          tags?: Json | null;
          toeic_meaning?: string | null;
          updated_at?: string | null;
          word?: string | null;
          word_normalized?: string | null;
        };
        Relationships: [];
      };
      vocab_srs_review_logs: {
        Row: {
          card_id: string;
          direction: string;
          grade_choice: string | null;
          id: string;
          is_correct: boolean;
          mastery_after: number;
          reviewed_at: string;
          student_id: string;
        };
        Insert: {
          card_id?: string | null;
          direction?: string | null;
          grade_choice?: string | null;
          id?: string | null;
          is_correct?: boolean | null;
          mastery_after?: number | null;
          reviewed_at?: string | null;
          student_id?: string | null;
        };
        Update: {
          card_id?: string | null;
          direction?: string | null;
          grade_choice?: string | null;
          id?: string | null;
          is_correct?: boolean | null;
          mastery_after?: number | null;
          reviewed_at?: string | null;
          student_id?: string | null;
        };
        Relationships: [];
      };
      writing_comment_bank: {
        Row: {
          comment_text: string;
          created_at: string;
          id: string;
          short_title: string;
          suggested_pattern: string | null;
          tag_code: string;
          teacher_id: string;
          usage_count: number;
        };
        Insert: {
          comment_text?: string | null;
          created_at?: string | null;
          id?: string | null;
          short_title?: string | null;
          suggested_pattern?: string | null;
          tag_code?: string | null;
          teacher_id?: string | null;
          usage_count?: number | null;
        };
        Update: {
          comment_text?: string | null;
          created_at?: string | null;
          id?: string | null;
          short_title?: string | null;
          suggested_pattern?: string | null;
          tag_code?: string | null;
          teacher_id?: string | null;
          usage_count?: number | null;
        };
        Relationships: [];
      };
      writing_error_tags: {
        Row: {
          code: string;
          color_hex: string;
          description: string;
          id: string;
          is_active: boolean;
          label: string;
          sort_order: number;
          teacher_id: string;
        };
        Insert: {
          code?: string | null;
          color_hex?: string | null;
          description?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          label?: string | null;
          sort_order?: number | null;
          teacher_id?: string | null;
        };
        Update: {
          code?: string | null;
          color_hex?: string | null;
          description?: string | null;
          id?: string | null;
          is_active?: boolean | null;
          label?: string | null;
          sort_order?: number | null;
          teacher_id?: string | null;
        };
        Relationships: [];
      };
      writing_submissions: {
        Row: {
          annotations: Json;
          completed_at: string | null;
          criteria_scores: Json;
          draft1_submitted_at: string | null;
          draft1_telemetry: Json;
          draft1_text: string;
          draft1_word_count: number;
          draft2_submitted_at: string | null;
          draft2_telemetry: Json | null;
          draft2_text: string | null;
          draft2_word_count: number | null;
          error_summary_counts: Json;
          flagged_sentence_fixes: Json | null;
          graded_at: string | null;
          id: string;
          sample_upgrade_text: string | null;
          student_id: string;
          task_id: string;
          teacher_final_comment: string | null;
          teacher_overall_feedback: string;
          updated_at: string;
          used_required_items: Json;
        };
        Insert: {
          annotations?: Json | null;
          completed_at?: string | null;
          criteria_scores?: Json | null;
          draft1_submitted_at?: string | null;
          draft1_telemetry?: Json | null;
          draft1_text?: string | null;
          draft1_word_count?: number | null;
          draft2_submitted_at?: string | null;
          draft2_telemetry?: Json | null;
          draft2_text?: string | null;
          draft2_word_count?: number | null;
          error_summary_counts?: Json | null;
          flagged_sentence_fixes?: Json | null;
          graded_at?: string | null;
          id?: string | null;
          sample_upgrade_text?: string | null;
          student_id?: string | null;
          task_id?: string | null;
          teacher_final_comment?: string | null;
          teacher_overall_feedback?: string | null;
          updated_at?: string | null;
          used_required_items?: Json | null;
        };
        Update: {
          annotations?: Json | null;
          completed_at?: string | null;
          criteria_scores?: Json | null;
          draft1_submitted_at?: string | null;
          draft1_telemetry?: Json | null;
          draft1_text?: string | null;
          draft1_word_count?: number | null;
          draft2_submitted_at?: string | null;
          draft2_telemetry?: Json | null;
          draft2_text?: string | null;
          draft2_word_count?: number | null;
          error_summary_counts?: Json | null;
          flagged_sentence_fixes?: Json | null;
          graded_at?: string | null;
          id?: string | null;
          sample_upgrade_text?: string | null;
          student_id?: string | null;
          task_id?: string | null;
          teacher_final_comment?: string | null;
          teacher_overall_feedback?: string | null;
          updated_at?: string | null;
          used_required_items?: Json | null;
        };
        Relationships: [];
      };
      writing_tasks: {
        Row: {
          allow_prefill_draft1_on_rewrite: boolean;
          assigned_student_ids: Json;
          chart_image_url: string | null;
          created_at: string;
          due_at: string | null;
          id: string;
          min_words: number;
          prompt_text: string;
          required_items: Json;
          rubric_notes: string | null;
          strict_no_paste: boolean;
          target_class_ids: Json;
          teacher_id: string;
          time_limit_minutes: number | null;
          title: string;
        };
        Insert: {
          allow_prefill_draft1_on_rewrite?: boolean | null;
          assigned_student_ids?: Json | null;
          chart_image_url?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          min_words?: number | null;
          prompt_text?: string | null;
          required_items?: Json | null;
          rubric_notes?: string | null;
          strict_no_paste?: boolean | null;
          target_class_ids?: Json | null;
          teacher_id?: string | null;
          time_limit_minutes?: number | null;
          title?: string | null;
        };
        Update: {
          allow_prefill_draft1_on_rewrite?: boolean | null;
          assigned_student_ids?: Json | null;
          chart_image_url?: string | null;
          created_at?: string | null;
          due_at?: string | null;
          id?: string | null;
          min_words?: number | null;
          prompt_text?: string | null;
          required_items?: Json | null;
          rubric_notes?: string | null;
          strict_no_paste?: boolean | null;
          target_class_ids?: Json | null;
          teacher_id?: string | null;
          time_limit_minutes?: number | null;
          title?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      _compute_reading_section_evaluation: {
        Args: {
          p_section_id: string;
          p_answers?: Json;
        };
        Returns: Json;
      };
      acknowledge_student_feedback: {
        Args: {
          p_student_id: string;
          p_module_type: string;
          p_source_id: string;
          p_reaction: string;
          p_followup_note?: string;
        };
        Returns: Database["public"]["Tables"]["student_feedback_notifications"]["Row"];
      };
      add_student_vocab_by_pin: {
        Args: {
          p_pin: string;
          p_word: string;
          p_toeic_meaning: string;
          p_common_trap_meaning?: string;
          p_part_of_speech?: string;
          p_example_sentence?: string;
          p_source_label?: string;
        };
        Returns: Json;
      };
      bulk_sync_audio_scripts_by_code: {
        Args: {
          p_scripts: Json;
        };
        Returns: Json;
      };
      check_and_record_pin_attempt: {
        Args: {
          p_scope: string;
          p_outcome?: string;
        };
        Returns: Json;
      };
      compute_ielts_band: {
        Args: {
          p_correct: number;
          p_total: number;
          p_skill_section?: string;
        };
        Returns: number;
      };
      current_student_id: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      delete_single_submission: {
        Args: {
          p_submission_id: string;
        };
        Returns: boolean;
      };
      expand_ielts_variants: {
        Args: {
          p_raw: string;
        };
        Returns: string[];
      };
      extract_request_ip_hash: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      get_assignment_public_info: {
        Args: {
          p_code: string;
        };
        Returns: Json;
      };
      get_reading_book_detail: {
        Args: {
          p_pin?: string;
          p_book_id?: string;
        };
        Returns: Json;
      };
      get_student_error_redo_tasks: {
        Args: {
          p_student_id: string;
        };
        Returns: Json;
      };
      get_student_feedback_notifications: {
        Args: {
          p_student_id: string;
        };
        Returns: Database["public"]["Tables"]["student_feedback_notifications"]["Row"][];
      };
      get_student_listening_redo_detail: {
        Args: {
          p_redo_task_id: string;
          p_student_id: string;
        };
        Returns: Json;
      };
      get_student_listening_redos: {
        Args: {
          p_student_id: string;
        };
        Returns: Json;
      };
      get_student_pedagogy_settings: {
        Args: {
          p_pin?: string;
          p_student_id?: string;
        };
        Returns: Json;
      };
      get_student_progress_summary: {
        Args: {
          p_pin: string;
        };
        Returns: Json;
      };
      get_student_question_issue_reports: {
        Args: {
          p_student_id: string;
        };
        Returns: Database["public"]["Tables"]["question_issue_reports"]["Row"][];
      };
      get_student_reading_books: {
        Args: {
          p_pin?: string;
        };
        Returns: Json;
      };
      get_student_speaking_hub: {
        Args: {
          p_pin_code: string;
        };
        Returns: Json;
      };
      get_student_speaking_task_detail: {
        Args: {
          p_pin_code: string;
          p_task_id: string;
        };
        Returns: Json;
      };
      get_student_speed_reading_hub: {
        Args: {
          p_pin_code?: string;
          p_student_id?: string;
        };
        Returns: Json;
      };
      get_student_structure_clinic_detail: {
        Args: {
          p_pin_code: string;
          p_clinic_id: string;
        };
        Returns: Json;
      };
      get_student_structure_clinics: {
        Args: {
          p_pin_code: string;
        };
        Returns: Json;
      };
      get_student_vocab_deck: {
        Args: {
          p_pin: string;
          p_student_id?: string;
        };
        Returns: Json;
      };
      get_student_weakness_profile: {
        Args: {
          p_pin: string;
        };
        Returns: Json;
      };
      get_student_writing_hub: {
        Args: {
          p_pin_code: string;
        };
        Returns: Json;
      };
      get_student_writing_task_detail: {
        Args: {
          p_pin_code: string;
          p_task_id: string;
        };
        Returns: Json;
      };
      get_teacher_ai_usage_summary: {
        Args: {
          p_days?: number;
        };
        Returns: Json;
      };
      grade_student_vocab_card: {
        Args: {
          p_card_id: string;
          p_pin?: string;
          p_mastery_level?: number;
          p_next_review_at?: string;
          p_direction?: string;
          p_is_correct?: boolean;
          p_grade_choice?: string;
        };
        Returns: Json;
      };
      grade_text_answer: {
        Args: {
          p_student_text: string;
          p_accepted_answers: Json;
          p_fallback_correct?: string;
        };
        Returns: boolean;
      };
      issue_or_refresh_student_session: {
        Args: {
          p_student_id: string;
        };
        Returns: Json;
      };
      login_student_hub: {
        Args: {
          p_pin: string;
        };
        Returns: Json;
      };
      mark_student_feedback_seen: {
        Args: {
          p_student_id: string;
          p_module_type: string;
          p_source_id: string;
        };
        Returns: Database["public"]["Tables"]["student_feedback_notifications"]["Row"];
      };
      mark_submission_teacher_reviewed: {
        Args: {
          p_module: string;
          p_submission_id: string;
        };
        Returns: Json;
      };
      normalize_question_code: {
        Args: {
          p_text: string;
        };
        Returns: string;
      };
      persist_optimized_vocab_media: {
        Args: {
          p_card_id: string;
          p_media_url: string;
          p_media_type?: string;
        };
        Returns: boolean;
      };
      recompute_student_tag_mastery: {
        Args: {
          p_student_id: string;
          p_tag_id: string;
        };
        Returns: Database["public"]["Tables"]["student_tag_mastery"]["Row"];
      };
      record_error_review_attempt: {
        Args: {
          p_error_bank_id: string;
          p_selected_option?: string;
          p_verified_reason?: boolean;
          p_is_lucky_guess?: boolean;
          p_pin?: string;
          p_is_correct?: boolean;
        };
        Returns: Json;
      };
      record_self_practice_attempt: {
        Args: {
          p_pin: string;
          p_error_bank_id: string;
          p_is_correct: boolean;
        };
        Returns: Json;
      };
      reset_assignment_data: {
        Args: {
          p_assignment_id: string;
        };
        Returns: Json;
      };
      reset_demo_student_history: {
        Args: {
          p_student_id: string;
        };
        Returns: Json;
      };
      reset_test_student_data: {
        Args: {
          p_student_id: string;
        };
        Returns: Json;
      };
      resolve_authorized_student_id: {
        Args: {
          p_student_id?: string;
          p_pin?: string;
        };
        Returns: string;
      };
      revoke_current_student_session: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      save_and_sync_question_audio_script: {
        Args: {
          p_question_id: string;
          p_audio_script: string;
          p_question_code?: string;
        };
        Returns: Json;
      };
      save_student_listening_redo_item: {
        Args: {
          p_redo_task_id: string;
          p_student_id: string;
          p_question_id: string;
          p_item_progress: Json;
        };
        Returns: Json;
      };
      save_student_reading_section: {
        Args: {
          p_pin?: string;
          p_book_id?: string;
          p_section_id?: string;
          p_answers?: Json;
          p_status?: string;
          p_time_spent_seconds?: number;
          p_reading_duration_seconds?: number;
          p_reading_wpm?: number;
        };
        Returns: Json;
      };
      save_student_vocab_study_direction: {
        Args: {
          p_direction: string;
          p_pin?: string;
        };
        Returns: Json;
      };
      save_vocab_game_session: {
        Args: {
          p_pin: string;
          p_game_type: string;
          p_score: number;
          p_duration_seconds: number;
          p_accuracy?: number;
          p_missed_words?: Json;
        };
        Returns: Json;
      };
      seed_default_writing_error_tags: {
        Args: {
          p_teacher_id: string;
        };
        Returns: undefined;
      };
      start_student_exam: {
        Args: {
          p_code: string;
          p_pin?: string;
        };
        Returns: Json;
      };
      start_student_vocab_session: {
        Args: {
          p_pin: string;
          p_student_id?: string;
        };
        Returns: Json;
      };
      student_add_shared_vocab_word: {
        Args: {
          p_pin?: string;
          p_student_id?: string;
          p_word?: string;
          p_part_of_speech?: string;
          p_toeic_meaning?: string;
          p_common_trap_meaning?: string;
          p_example_sentence?: string;
          p_media_url?: string;
          p_media_type?: string;
          p_source_label?: string;
        };
        Returns: Json;
      };
      student_add_vocab_card: {
        Args: {
          p_pin: string;
          p_word: string;
          p_example_sentence?: string;
          p_student_note?: string;
          p_source_label?: string;
        };
        Returns: Json;
      };
      submit_question_issue_report: {
        Args: {
          p_student_id?: string;
          p_student_name?: string;
          p_module_type?: string;
          p_container_id?: string;
          p_container_title?: string;
          p_item_id?: string;
          p_item_label?: string;
          p_issue_category?: string;
          p_message?: string;
          p_context_snapshot?: Json;
        };
        Returns: Database["public"]["Tables"]["question_issue_reports"]["Row"];
      };
      submit_speed_reading_attempt: {
        Args: {
          p_task_id: string;
          p_pin_code?: string;
          p_student_id?: string;
          p_attempt_context?: string;
          p_pacer_max_wpm?: number;
          p_reading_seconds?: number;
          p_quiz_answers?: Json;
          p_scan_answers?: Json;
          p_scan_avg_seconds?: number;
          p_tab_switch_count?: number;
          p_comprehension_correct?: number;
          p_scan_correct?: number;
        };
        Returns: Json;
      };
      submit_student_error_redo_task: {
        Args: {
          p_task_id: string;
          p_student_id: string;
          p_answers: Json;
          p_score_correct?: number;
          p_score_total?: number;
        };
        Returns: Json;
      };
      submit_student_exam: {
        Args: {
          p_code: string;
          p_pin?: string;
          p_started_at?: string;
          p_total_seconds?: number;
          p_tab_switch_count?: number;
          p_time_log_by_part?: Json;
          p_answers?: Json;
          p_auto_analysis?: Json;
          p_tag_attempts?: Json;
          p_client_attempt_id?: string;
        };
        Returns: Json;
      };
      submit_student_speaking_link: {
        Args: {
          p_pin_code: string;
          p_task_id: string;
          p_recording_url: string;
          p_source_type?: string;
          p_external_score_pct?: number;
          p_result_screenshot_url?: string;
          p_student_note?: string;
        };
        Returns: Json;
      };
      submit_student_structure_clinic: {
        Args: {
          p_pin_code: string;
          p_clinic_id: string;
          p_concept_check_passed?: boolean;
          p_guided_answers?: Json;
          p_guided_score_correct?: number;
          p_guided_score_total?: number;
          p_student_sentences?: Json;
          p_anti_cheat_telemetry?: Json;
        };
        Returns: Json;
      };
      submit_student_writing_draft1: {
        Args: {
          p_pin_code: string;
          p_task_id: string;
          p_draft1_text: string;
          p_draft1_word_count: number;
          p_used_required_items?: Json;
          p_telemetry?: Json;
        };
        Returns: Json;
      };
      submit_student_writing_rewrite: {
        Args: {
          p_pin_code: string;
          p_task_id: string;
          p_draft2_text: string;
          p_draft2_word_count: number;
          p_flagged_sentence_fixes?: Json;
          p_telemetry?: Json;
        };
        Returns: Json;
      };
      sync_student_question_outcomes: {
        Args: {
          p_student_id: string;
          p_outcomes: Json;
          p_mastery_threshold?: number;
        };
        Returns: Json;
      };
      teacher_bulk_apply_reading_answer_key: {
        Args: {
          p_book_id: string;
          p_items?: Json;
          p_regrade_auto?: boolean;
        };
        Returns: Json;
      };
      teacher_grade_reading_submission: {
        Args: {
          p_submission_id: string;
          p_teacher_feedback?: string;
          p_teacher_item_notes?: Json;
          p_manual_evaluations?: Json;
          p_grading_status?: string;
          p_redo_required?: boolean;
        };
        Returns: Json;
      };
      unlock_error_review_early: {
        Args: {
          p_error_bank_id: string;
        };
        Returns: Json;
      };
      update_question_key_and_regrade: {
        Args: {
          p_question_id: string;
          p_new_correct_option: string;
          p_sync_same_code?: boolean;
        };
        Returns: Json;
      };
      upsert_student_feedback_notification: {
        Args: {
          p_student_id: string;
          p_module_type: string;
          p_source_id: string;
          p_title: string;
          p_summary_preview?: string;
          p_container_id?: string;
          p_section_key?: string;
          p_requires_redo?: boolean;
        };
        Returns: Database["public"]["Tables"]["student_feedback_notifications"]["Row"];
      };
      upsert_teacher_error_interventions: {
        Args: {
          p_items: Json;
        };
        Returns: number;
      };
      upsert_teacher_pedagogy_settings: {
        Args: {
          p_mastery_streak_threshold: number;
        };
        Returns: Json;
      };
      verify_or_edit_error_tags: {
        Args: {
          p_ids: string[];
          p_error_tags?: string[];
          p_primary_tag?: string;
          p_sub_skill?: string;
          p_teacher_note?: string;
          p_mark_as_teacher_edit?: boolean;
        };
        Returns: number;
      };
      verify_student_pin: {
        Args: {
          p_pin: string;
          p_student_id?: string;
          p_assignment_code?: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
