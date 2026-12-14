export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      ai_predictions: {
        Row: {
          confidence: number;
          created_at: string;
          event_id: string;
          id: string;
          model_type: string;
          model_version: string;
          prediction_label: string;
          risk_score: number;
        };
        Insert: {
          confidence: number;
          created_at?: string;
          event_id: string;
          id?: string;
          model_type?: string;
          model_version?: string;
          prediction_label: string;
          risk_score: number;
        };
        Update: {
          confidence?: number;
          created_at?: string;
          event_id?: string;
          id?: string;
          model_type?: string;
          model_version?: string;
          prediction_label?: string;
          risk_score?: number;
        };
        Relationships: [
          {
            foreignKeyName: "ai_predictions_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: true;
            referencedRelation: "proctoring_events";
            referencedColumns: ["id"];
          },
        ];
      };
      answers: {
        Row: {
          answer_text: string | null;
          attempt_id: string;
          awarded_marks: number | null;
          client_saved_at: string | null;
          id: string;
          marked_for_review: boolean;
          question_id: string;
          selected_option_id: string | null;
          server_saved_at: string;
        };
        Insert: {
          answer_text?: string | null;
          attempt_id: string;
          awarded_marks?: number | null;
          client_saved_at?: string | null;
          id?: string;
          marked_for_review?: boolean;
          question_id: string;
          selected_option_id?: string | null;
          server_saved_at?: string;
        };
        Update: {
          answer_text?: string | null;
          attempt_id?: string;
          awarded_marks?: number | null;
          client_saved_at?: string | null;
          id?: string;
          marked_for_review?: boolean;
          question_id?: string;
          selected_option_id?: string | null;
          server_saved_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "answers_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "answers_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "answers_selected_option_id_fkey";
            columns: ["selected_option_id"];
            isOneToOne: false;
            referencedRelation: "question_options";
            referencedColumns: ["id"];
          },
        ];
      };
      appeals: {
        Row: {
          attempt_id: string;
          created_at: string;
          decision_id: string;
          id: string;
          reason: string;
          responded_at: string | null;
          responded_by: string | null;
          response_notes: string | null;
          status: string;
          student_id: string;
        };
        Insert: {
          attempt_id: string;
          created_at?: string;
          decision_id: string;
          id?: string;
          reason: string;
          responded_at?: string | null;
          responded_by?: string | null;
          response_notes?: string | null;
          status?: string;
          student_id: string;
        };
        Update: {
          attempt_id?: string;
          created_at?: string;
          decision_id?: string;
          id?: string;
          reason?: string;
          responded_at?: string | null;
          responded_by?: string | null;
          response_notes?: string | null;
          status?: string;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "appeals_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "appeals_decision_id_fkey";
            columns: ["decision_id"];
            isOneToOne: true;
            referencedRelation: "review_decisions";
            referencedColumns: ["id"];
          },
        ];
      };
      attempts: {
        Row: {
          ai_fallback: boolean;
          attempt_no: number;
          created_at: string;
          deadline_at: string | null;
          exam_id: string;
          final_cutoff_at: string | null;
          id: string;
          is_flagged: boolean;
          legal_hold: boolean;
          question_order: Json;
          risk_config_snapshot: Json;
          risk_level: string;
          risk_score: number;
          started_at: string | null;
          status: string;
          student_id: string;
          submit_reason: string | null;
          submitted_at: string | null;
        };
        Insert: {
          ai_fallback?: boolean;
          attempt_no?: number;
          created_at?: string;
          deadline_at?: string | null;
          exam_id: string;
          final_cutoff_at?: string | null;
          id?: string;
          is_flagged?: boolean;
          legal_hold?: boolean;
          question_order?: Json;
          risk_config_snapshot?: Json;
          risk_level?: string;
          risk_score?: number;
          started_at?: string | null;
          status?: string;
          student_id: string;
          submit_reason?: string | null;
          submitted_at?: string | null;
        };
        Update: {
          ai_fallback?: boolean;
          attempt_no?: number;
          created_at?: string;
          deadline_at?: string | null;
          exam_id?: string;
          final_cutoff_at?: string | null;
          id?: string;
          is_flagged?: boolean;
          legal_hold?: boolean;
          question_order?: Json;
          risk_config_snapshot?: Json;
          risk_level?: string;
          risk_score?: number;
          started_at?: string | null;
          status?: string;
          student_id?: string;
          submit_reason?: string | null;
          submitted_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "attempts_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "attempts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          details: Json;
          id: string;
          target_id: string | null;
          target_type: string | null;
        };
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          target_id?: string | null;
          target_type?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          details?: Json;
          id?: string;
          target_id?: string | null;
          target_type?: string | null;
        };
        Relationships: [];
      };
      consents: {
        Row: {
          accepted_at: string;
          attempt_id: string;
          camera_permission: string;
          id: string;
          notice_version: string;
          user_agent: string | null;
          withdrawn_at: string | null;
        };
        Insert: {
          accepted_at?: string;
          attempt_id: string;
          camera_permission: string;
          id?: string;
          notice_version: string;
          user_agent?: string | null;
          withdrawn_at?: string | null;
        };
        Update: {
          accepted_at?: string;
          attempt_id?: string;
          camera_permission?: string;
          id?: string;
          notice_version?: string;
          user_agent?: string | null;
          withdrawn_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "consents_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: true;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      courses: {
        Row: {
          course_code: string;
          course_name: string;
          created_at: string;
          department: string | null;
          id: string;
          teacher_id: string;
        };
        Insert: {
          course_code: string;
          course_name: string;
          created_at?: string;
          department?: string | null;
          id?: string;
          teacher_id: string;
        };
        Update: {
          course_code?: string;
          course_name?: string;
          created_at?: string;
          department?: string | null;
          id?: string;
          teacher_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "courses_teacher_id_fkey";
            columns: ["teacher_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      enrollments: {
        Row: {
          course_id: string;
          enrolled_at: string;
          id: string;
          student_id: string;
        };
        Insert: {
          course_id: string;
          enrolled_at?: string;
          id?: string;
          student_id: string;
        };
        Update: {
          course_id?: string;
          enrolled_at?: string;
          id?: string;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "enrollments_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "enrollments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      evidence: {
        Row: {
          attempt_id: string;
          captured_at: string;
          event_id: string;
          id: string;
          legal_hold: boolean;
          mime_type: string;
          retention_until: string | null;
          storage_path: string;
        };
        Insert: {
          attempt_id: string;
          captured_at?: string;
          event_id: string;
          id?: string;
          legal_hold?: boolean;
          mime_type?: string;
          retention_until?: string | null;
          storage_path: string;
        };
        Update: {
          attempt_id?: string;
          captured_at?: string;
          event_id?: string;
          id?: string;
          legal_hold?: boolean;
          mime_type?: string;
          retention_until?: string | null;
          storage_path?: string;
        };
        Relationships: [
          {
            foreignKeyName: "evidence_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "evidence_event_id_fkey";
            columns: ["event_id"];
            isOneToOne: false;
            referencedRelation: "proctoring_events";
            referencedColumns: ["id"];
          },
        ];
      };
      exam_questions: {
        Row: {
          display_order: number;
          exam_id: string;
          marks: number;
          question_id: string;
        };
        Insert: {
          display_order?: number;
          exam_id: string;
          marks?: number;
          question_id: string;
        };
        Update: {
          display_order?: number;
          exam_id?: string;
          marks?: number;
          question_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "exam_questions_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "exam_questions_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      exams: {
        Row: {
          course_id: string;
          created_at: string;
          created_by: string;
          description: string | null;
          duration_minutes: number;
          end_time: string;
          id: string;
          instructions: string | null;
          pass_percentage: number;
          shuffle_options: boolean;
          shuffle_questions: boolean;
          start_time: string;
          status: string;
          title: string;
          total_marks: number;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          created_by: string;
          description?: string | null;
          duration_minutes: number;
          end_time: string;
          id?: string;
          instructions?: string | null;
          pass_percentage?: number;
          shuffle_options?: boolean;
          shuffle_questions?: boolean;
          start_time: string;
          status?: string;
          title: string;
          total_marks?: number;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          duration_minutes?: number;
          end_time?: string;
          id?: string;
          instructions?: string | null;
          pass_percentage?: number;
          shuffle_options?: boolean;
          shuffle_questions?: boolean;
          start_time?: string;
          status?: string;
          title?: string;
          total_marks?: number;
        };
        Relationships: [
          {
            foreignKeyName: "exams_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      notifications: {
        Row: {
          created_at: string;
          id: string;
          message: string;
          read_at: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          message: string;
          read_at?: string | null;
          title: string;
          type: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message?: string;
          read_at?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      proctoring_events: {
        Row: {
          attempt_id: string;
          event_time: string;
          event_type: string;
          id: string;
          metadata: Json;
          review_status: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          reviewer_notes: string | null;
          severity: string;
          source: string;
        };
        Insert: {
          attempt_id: string;
          event_time?: string;
          event_type: string;
          id?: string;
          metadata?: Json;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          severity?: string;
          source?: string;
        };
        Update: {
          attempt_id?: string;
          event_time?: string;
          event_type?: string;
          id?: string;
          metadata?: Json;
          review_status?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          reviewer_notes?: string | null;
          severity?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: "proctoring_events_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          department: string | null;
          email: string;
          full_name: string;
          id: string;
          phone: string | null;
          semester: string | null;
          status: string;
          updated_at: string;
          user_code: string | null;
        };
        Insert: {
          created_at?: string;
          department?: string | null;
          email?: string;
          full_name?: string;
          id: string;
          phone?: string | null;
          semester?: string | null;
          status?: string;
          updated_at?: string;
          user_code?: string | null;
        };
        Update: {
          created_at?: string;
          department?: string | null;
          email?: string;
          full_name?: string;
          id?: string;
          phone?: string | null;
          semester?: string | null;
          status?: string;
          updated_at?: string;
          user_code?: string | null;
        };
        Relationships: [];
      };
      question_options: {
        Row: {
          id: string;
          is_correct: boolean;
          option_text: string;
          question_id: string;
          sort_order: number;
        };
        Insert: {
          id?: string;
          is_correct?: boolean;
          option_text: string;
          question_id: string;
          sort_order?: number;
        };
        Update: {
          id?: string;
          is_correct?: boolean;
          option_text?: string;
          question_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "question_options_question_id_fkey";
            columns: ["question_id"];
            isOneToOne: false;
            referencedRelation: "questions";
            referencedColumns: ["id"];
          },
        ];
      };
      questions: {
        Row: {
          course_id: string;
          created_at: string;
          created_by: string | null;
          difficulty: string;
          id: string;
          marks: number;
          question_text: string;
          question_type: string;
          topic: string | null;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          created_by?: string | null;
          difficulty?: string;
          id?: string;
          marks?: number;
          question_text: string;
          question_type?: string;
          topic?: string | null;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          created_by?: string | null;
          difficulty?: string;
          id?: string;
          marks?: number;
          question_text?: string;
          question_type?: string;
          topic?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "questions_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      results: {
        Row: {
          attempt_id: string;
          grade: string;
          graded_at: string;
          id: string;
          obtained_marks: number;
          passed: boolean;
          percentage: number;
          published_at: string | null;
          published_by: string | null;
          total_marks: number;
        };
        Insert: {
          attempt_id: string;
          grade: string;
          graded_at?: string;
          id?: string;
          obtained_marks: number;
          passed: boolean;
          percentage: number;
          published_at?: string | null;
          published_by?: string | null;
          total_marks: number;
        };
        Update: {
          attempt_id?: string;
          grade?: string;
          graded_at?: string;
          id?: string;
          obtained_marks?: number;
          passed?: boolean;
          percentage?: number;
          published_at?: string | null;
          published_by?: string | null;
          total_marks?: number;
        };
        Relationships: [
          {
            foreignKeyName: "results_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: true;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      retake_grants: {
        Row: {
          created_at: string;
          exam_id: string;
          granted_by: string;
          id: string;
          reason: string;
          student_id: string;
          used_attempt_id: string | null;
        };
        Insert: {
          created_at?: string;
          exam_id: string;
          granted_by: string;
          id?: string;
          reason: string;
          student_id: string;
          used_attempt_id?: string | null;
        };
        Update: {
          created_at?: string;
          exam_id?: string;
          granted_by?: string;
          id?: string;
          reason?: string;
          student_id?: string;
          used_attempt_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "retake_grants_exam_id_fkey";
            columns: ["exam_id"];
            isOneToOne: false;
            referencedRelation: "exams";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "retake_grants_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      review_decisions: {
        Row: {
          attempt_id: string;
          decided_at: string;
          decision: string;
          id: string;
          notes: string | null;
          reviewer_id: string;
        };
        Insert: {
          attempt_id: string;
          decided_at?: string;
          decision: string;
          id?: string;
          notes?: string | null;
          reviewer_id: string;
        };
        Update: {
          attempt_id?: string;
          decided_at?: string;
          decision?: string;
          id?: string;
          notes?: string | null;
          reviewer_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "review_decisions_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: true;
            referencedRelation: "attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      system_settings: {
        Row: {
          setting_key: string;
          setting_value: Json;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          setting_key: string;
          setting_value: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          setting_key?: string;
          setting_value?: Json;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      can_manage_exam: { Args: { _e: string }; Returns: boolean };
      can_manage_question: { Args: { _q: string }; Returns: boolean };
      can_staff_attempt: { Args: { _a: string }; Returns: boolean };
      duplicate_staff_exam: { Args: { _source: string }; Returns: string };
      finalize_attempt: {
        Args: { _attempt: string; _reason: string };
        Returns: undefined;
      };
      get_attempt_paper: { Args: { _attempt: string }; Returns: Json };
      get_my_role: { Args: never; Returns: string };
      grade_for: { Args: { _pct: number; _scale: Json }; Returns: string };
      grade_short_answers: {
        Args: { _attempt: string; _marks: Json };
        Returns: undefined;
      };
      grant_retake: {
        Args: { _exam: string; _reason: string; _student: string };
        Returns: string;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_course_teacher: { Args: { _course: string }; Returns: boolean };
      is_enrolled: { Args: { _course: string }; Returns: boolean };
      log_evidence_view: { Args: { _evidence: string }; Returns: undefined };
      log_proctoring_event: {
        Args: {
          _attempt: string;
          _evidence_path: string;
          _metadata: Json;
          _severity: string;
          _source: string;
          _type: string;
        };
        Returns: Json;
      };
      notify: {
        Args: { _msg: string; _title: string; _type: string; _user: string };
        Returns: undefined;
      };
      owns_attempt: { Args: { _a: string }; Returns: boolean };
      publish_attempt_result: { Args: { _attempt: string }; Returns: string };
      publish_exam: { Args: { _exam: string }; Returns: undefined };
      publish_exam_results: { Args: { _exam: string }; Returns: Json };
      purge_expired_evidence: { Args: never; Returns: Json };
      recalc_risk: { Args: { _attempt: string }; Returns: number };
      record_review: {
        Args: { _attempt: string; _decision: string; _notes: string };
        Returns: undefined;
      };
      respond_appeal: {
        Args: { _appeal: string; _notes: string; _status: string };
        Returns: undefined;
      };
      review_event: {
        Args: { _event: string; _notes: string; _status: string };
        Returns: undefined;
      };
      save_answer: {
        Args: {
          _answer_text: string;
          _attempt: string;
          _client_saved_at: string;
          _marked: boolean;
          _option: string;
          _question: string;
        };
        Returns: Json;
      };
      save_staff_exam: {
        Args: { _exam: Json; _publish?: boolean };
        Returns: string;
      };
      save_staff_question: { Args: { _question: Json }; Returns: string };
      server_time: { Args: never; Returns: string };
      set_legal_hold: {
        Args: { _attempt: string; _hold: boolean };
        Returns: undefined;
      };
      set_user_access: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _status?: string;
          _target: string;
        };
        Returns: undefined;
      };
      setting: { Args: { _key: string }; Returns: Json };
      start_attempt: {
        Args: {
          _camera: string;
          _exam: string;
          _notice_version: string;
          _user_agent: string;
        };
        Returns: string;
      };
      submit_appeal: {
        Args: { _attempt: string; _reason: string };
        Returns: string;
      };
      submit_attempt: { Args: { _attempt: string }; Returns: Json };
      sweep_overdue_attempts: { Args: never; Returns: number };
      update_setting: {
        Args: { _key: string; _value: Json };
        Returns: undefined;
      };
      withdraw_camera_consent: {
        Args: { _attempt: string };
        Returns: undefined;
      };
      write_audit: {
        Args: {
          _action: string;
          _details?: Json;
          _target_id: string;
          _target_type: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      app_role: "student" | "teacher" | "admin";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["student", "teacher", "admin"],
    },
  },
} as const;
