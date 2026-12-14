import { DEFAULT_GRADE_SCALE, DEFAULT_RISK_CONFIG } from "../lib/proctoai-domain.ts";

export const LOCAL_POSTGRES_DDL = `
DO $$
BEGIN
  CREATE TYPE app_role AS ENUM ('student', 'teacher', 'admin');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  join_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  firebase_uid text UNIQUE,
  password_hash text,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE,
  user_code text,
  department text,
  semester text,
  phone text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profiles_org_idx ON profiles (organization_id);

CREATE TABLE IF NOT EXISTS user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  CONSTRAINT user_roles_user_id_role_key UNIQUE (user_id, role)
);

CREATE TABLE IF NOT EXISTS system_settings (
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  setting_key text NOT NULL,
  setting_value jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, setting_key)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id uuid,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_target_idx ON audit_logs (target_type, target_id, created_at);
CREATE INDEX IF NOT EXISTS audit_logs_org_created_idx ON audit_logs (organization_id, created_at);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_read_idx ON notifications (user_id, read_at);

CREATE TABLE IF NOT EXISTS courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  course_code text NOT NULL,
  course_name text NOT NULL,
  department text,
  teacher_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT courses_org_course_code_key UNIQUE (organization_id, course_code)
);

CREATE TABLE IF NOT EXISTS enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT enrollments_course_id_student_id_key UNIQUE (course_id, student_id)
);

CREATE TABLE IF NOT EXISTS questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  question_type text NOT NULL DEFAULT 'mcq',
  question_text text NOT NULL,
  topic text,
  difficulty text NOT NULL DEFAULT 'medium',
  marks numeric NOT NULL DEFAULT '1',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_text text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL,
  title text NOT NULL,
  description text,
  instructions text,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  duration_minutes integer NOT NULL,
  total_marks numeric NOT NULL DEFAULT '0',
  pass_percentage numeric NOT NULL DEFAULT '50',
  shuffle_questions boolean NOT NULL DEFAULT true,
  shuffle_options boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exams_course_status_start_idx ON exams (course_id, status, start_time);

CREATE TABLE IF NOT EXISTS exam_questions (
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  marks numeric NOT NULL DEFAULT '1',
  display_order integer NOT NULL DEFAULT 0,
  PRIMARY KEY (exam_id, question_id)
);

CREATE TABLE IF NOT EXISTS attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
  attempt_no integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'InProgress',
  is_flagged boolean NOT NULL DEFAULT false,
  risk_config_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  question_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz,
  deadline_at timestamptz,
  final_cutoff_at timestamptz,
  submitted_at timestamptz,
  submit_reason text,
  risk_score integer NOT NULL DEFAULT 0,
  risk_level text NOT NULL DEFAULT 'low',
  ai_fallback boolean NOT NULL DEFAULT true,
  legal_hold boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attempts_exam_id_student_id_attempt_no_key UNIQUE (exam_id, student_id, attempt_no)
);
CREATE UNIQUE INDEX IF NOT EXISTS attempts_active_lock
  ON attempts (exam_id, student_id)
  WHERE status IN ('NotStarted', 'InProgress', 'Flagged');

CREATE TABLE IF NOT EXISTS consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES attempts(id) ON DELETE CASCADE,
  notice_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  user_agent text,
  camera_permission text NOT NULL,
  withdrawn_at timestamptz
);

CREATE TABLE IF NOT EXISTS answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
  selected_option_id uuid REFERENCES question_options(id) ON DELETE RESTRICT,
  answer_text text,
  marked_for_review boolean NOT NULL DEFAULT false,
  awarded_marks numeric,
  client_saved_at timestamptz,
  server_saved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT answers_attempt_id_question_id_key UNIQUE (attempt_id, question_id)
);

CREATE TABLE IF NOT EXISTS proctoring_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  source text NOT NULL DEFAULT 'browser',
  severity text NOT NULL DEFAULT 'low',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  event_time timestamptz NOT NULL DEFAULT now(),
  review_status text NOT NULL DEFAULT 'pending',
  reviewer_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS proctoring_events_attempt_time_idx ON proctoring_events (attempt_id, event_time);

CREATE TABLE IF NOT EXISTS ai_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE REFERENCES proctoring_events(id) ON DELETE CASCADE,
  model_type text NOT NULL DEFAULT 'hybrid',
  prediction_label text NOT NULL,
  confidence numeric NOT NULL,
  risk_score numeric NOT NULL,
  model_version text NOT NULL DEFAULT 'v1.0.0',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES proctoring_events(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  image_data text,
  captured_at timestamptz NOT NULL DEFAULT now(),
  retention_until timestamptz,
  legal_hold boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS evidence_retention_hold_idx ON evidence (retention_until, legal_hold);

CREATE TABLE IF NOT EXISTS results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES attempts(id) ON DELETE CASCADE,
  obtained_marks numeric NOT NULL,
  total_marks numeric NOT NULL,
  percentage numeric NOT NULL,
  grade text NOT NULL,
  passed boolean NOT NULL,
  graded_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by uuid
);

CREATE TABLE IF NOT EXISTS review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES attempts(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL,
  decision text NOT NULL,
  notes text,
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL UNIQUE REFERENCES review_decisions(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  response_notes text,
  responded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);

CREATE TABLE IF NOT EXISTS retake_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_attempt_id uuid
);
`;

export const DEFAULT_LOCAL_SETTINGS_ROWS: Array<[string, unknown]> = [
  ["risk_weights", DEFAULT_RISK_CONFIG.risk_weights],
  ["flag_threshold", DEFAULT_RISK_CONFIG.flag_threshold],
  ["low_max", DEFAULT_RISK_CONFIG.low_max],
  ["medium_max", DEFAULT_RISK_CONFIG.medium_max],
  ["browser_weight", DEFAULT_RISK_CONFIG.browser_weight],
  ["ai_weight", DEFAULT_RISK_CONFIG.ai_weight],
  ["capture_interval", 10],
  ["camera_policy", "block"],
  ["grade_scale", DEFAULT_GRADE_SCALE],
  ["retention_days", 30],
  ["otp_enabled", false],
  [
    "institution",
    {
      name: "Apex State University",
      code: "ASU-8042",
      timezone: "UTC",
      contact: "exams@apex.edu",
    },
  ],
  [
    "notifications",
    {
      exam_published: true,
      result_published: true,
      review_decision: true,
      appeal_outcome: true,
      email: false,
    },
  ],
];
