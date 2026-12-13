
-- ============ ENUMS & CORE ============
CREATE TYPE public.app_role AS ENUM ('student','teacher','admin');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  user_code text,
  department text,
  semester text,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role::text FROM public.user_roles WHERE user_id = auth.uid()
  ORDER BY CASE role WHEN 'admin' THEN 1 WHEN 'teacher' THEN 2 ELSE 3 END LIMIT 1
$$;

CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.has_role(auth.uid(),'teacher') OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "roles read" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'teacher'));

-- Prevent non-admins changing their own status
CREATE OR REPLACE FUNCTION public.guard_profile_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') AND auth.uid() IS NOT NULL THEN
    NEW.status := OLD.status;
    NEW.user_code := OLD.user_code;
    NEW.email := OLD.email;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER trg_guard_profile BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _role public.app_role;
BEGIN
  _role := COALESCE(NULLIF(NEW.raw_app_meta_data->>'provision_role',''),'student')::public.app_role;
  INSERT INTO public.profiles (id, full_name, email, user_code, department, semester)
  VALUES (NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email,'@',1)),
    NEW.email,
    NEW.raw_user_meta_data->>'user_code',
    NEW.raw_user_meta_data->>'department',
    NEW.raw_user_meta_data->>'semester')
  ON CONFLICT (id) DO NOTHING;
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, _role) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ SETTINGS / AUDIT / NOTIFICATIONS ============
CREATE TABLE public.system_settings (
  setting_key text PRIMARY KEY,
  setting_value jsonb NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.system_settings TO authenticated;
GRANT ALL ON public.system_settings TO service_role;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "settings read" ON public.system_settings FOR SELECT TO authenticated USING (true);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.audit_logs (target_type, target_id, created_at);
GRANT SELECT ON public.audit_logs TO authenticated;
GRANT ALL ON public.audit_logs TO service_role;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "audit admin read" ON public.audit_logs FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE OR REPLACE FUNCTION public.write_audit(_action text, _target_type text, _target_id text, _details jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.audit_logs(actor_id, action, target_type, target_id, details) VALUES (auth.uid(), _action, _target_type, _target_id, COALESCE(_details,'{}'::jsonb));
$$;
REVOKE EXECUTE ON FUNCTION public.write_audit(text,text,text,jsonb) FROM PUBLIC, anon;

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.notifications (user_id, read_at);
GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own notifications upd" ON public.notifications FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "own notifications del" ON public.notifications FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.notify(_user uuid, _type text, _title text, _msg text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.notifications(user_id, type, title, message) VALUES (_user, _type, _title, _msg);
$$;
REVOKE EXECUTE ON FUNCTION public.notify(uuid,text,text,text) FROM PUBLIC, anon, authenticated;

-- ============ COURSES ============
CREATE TABLE public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_code text NOT NULL UNIQUE,
  course_name text NOT NULL,
  department text,
  teacher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.courses TO authenticated;
GRANT ALL ON public.courses TO service_role;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  enrolled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, student_id)
);
GRANT SELECT, INSERT, DELETE ON public.enrollments TO authenticated;
GRANT ALL ON public.enrollments TO service_role;
ALTER TABLE public.enrollments ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_course_teacher(_course uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.courses WHERE id = _course AND teacher_id = auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.is_enrolled(_course uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.enrollments WHERE course_id = _course AND student_id = auth.uid())
$$;

CREATE POLICY "courses read" ON public.courses FOR SELECT TO authenticated USING (true);
CREATE POLICY "courses insert" ON public.courses FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(),'admin') OR (public.has_role(auth.uid(),'teacher') AND teacher_id = auth.uid()));
CREATE POLICY "courses update" ON public.courses FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR teacher_id = auth.uid())
  WITH CHECK (public.has_role(auth.uid(),'admin') OR teacher_id = auth.uid());
CREATE POLICY "courses delete" ON public.courses FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE POLICY "enroll read" ON public.enrollments FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "enroll insert" ON public.enrollments FOR INSERT TO authenticated
  WITH CHECK (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "enroll delete" ON public.enrollments FOR DELETE TO authenticated
  USING (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));

-- ============ QUESTION BANK ============
CREATE TABLE public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  question_type text NOT NULL DEFAULT 'mcq' CHECK (question_type IN ('mcq','true_false','short')),
  question_text text NOT NULL,
  topic text,
  difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
  marks numeric NOT NULL DEFAULT 1 CHECK (marks > 0),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.questions TO authenticated;
GRANT ALL ON public.questions TO service_role;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "questions staff" ON public.questions FOR ALL TO authenticated
  USING (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.question_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  option_text text NOT NULL,
  is_correct boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 0
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.question_options TO authenticated;
GRANT ALL ON public.question_options TO service_role;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.can_manage_question(_q uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.questions q WHERE q.id = _q AND (public.is_course_teacher(q.course_id) OR public.has_role(auth.uid(),'admin')))
$$;
CREATE POLICY "options staff" ON public.question_options FOR ALL TO authenticated
  USING (public.can_manage_question(question_id)) WITH CHECK (public.can_manage_question(question_id));

-- ============ EXAMS ============
CREATE TABLE public.exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE RESTRICT,
  created_by uuid NOT NULL,
  title text NOT NULL,
  description text,
  instructions text,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  duration_minutes int NOT NULL CHECK (duration_minutes > 0),
  total_marks numeric NOT NULL DEFAULT 0,
  pass_percentage numeric NOT NULL DEFAULT 50,
  shuffle_questions boolean NOT NULL DEFAULT true,
  shuffle_options boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.exams (course_id, status, start_time);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exams TO authenticated;
GRANT ALL ON public.exams TO service_role;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "exams student read" ON public.exams FOR SELECT TO authenticated
  USING (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin') OR (status <> 'draft' AND public.is_enrolled(course_id)));
CREATE POLICY "exams staff insert" ON public.exams FOR INSERT TO authenticated
  WITH CHECK (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "exams staff update" ON public.exams FOR UPDATE TO authenticated
  USING (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "exams staff delete" ON public.exams FOR DELETE TO authenticated
  USING (public.is_course_teacher(course_id) OR public.has_role(auth.uid(),'admin'));

CREATE TABLE public.exam_questions (
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE RESTRICT,
  marks numeric NOT NULL DEFAULT 1,
  display_order int NOT NULL DEFAULT 0,
  PRIMARY KEY (exam_id, question_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.exam_questions TO authenticated;
GRANT ALL ON public.exam_questions TO service_role;
ALTER TABLE public.exam_questions ENABLE ROW LEVEL SECURITY;
CREATE OR REPLACE FUNCTION public.can_manage_exam(_e uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.exams e WHERE e.id = _e AND (public.is_course_teacher(e.course_id) OR public.has_role(auth.uid(),'admin')))
$$;
CREATE POLICY "exam_q staff" ON public.exam_questions FOR ALL TO authenticated
  USING (public.can_manage_exam(exam_id)) WITH CHECK (public.can_manage_exam(exam_id));

-- ============ ATTEMPTS ============
CREATE TABLE public.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE RESTRICT,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  attempt_no int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'InProgress' CHECK (status IN ('NotStarted','InProgress','Flagged','Submitted','PendingManualGrading','Graded','Reviewed','Published')),
  is_flagged boolean NOT NULL DEFAULT false,
  risk_config_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  question_order jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz,
  deadline_at timestamptz,
  final_cutoff_at timestamptz,
  submitted_at timestamptz,
  submit_reason text,
  risk_score int NOT NULL DEFAULT 0,
  risk_level text NOT NULL DEFAULT 'low',
  ai_fallback boolean NOT NULL DEFAULT true,
  legal_hold boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, student_id, attempt_no)
);
-- active lock: at most one active attempt per student per exam
CREATE UNIQUE INDEX attempts_active_lock ON public.attempts (exam_id, student_id) WHERE status IN ('NotStarted','InProgress','Flagged');
GRANT SELECT ON public.attempts TO authenticated;
GRANT ALL ON public.attempts TO service_role;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_staff_attempt(_a uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(),'admin') OR EXISTS (
    SELECT 1 FROM public.attempts a JOIN public.exams e ON e.id = a.exam_id
    JOIN public.courses c ON c.id = e.course_id WHERE a.id = _a AND c.teacher_id = auth.uid())
$$;
CREATE OR REPLACE FUNCTION public.owns_attempt(_a uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.attempts WHERE id = _a AND student_id = auth.uid())
$$;
CREATE POLICY "attempts read" ON public.attempts FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.can_staff_attempt(id));

CREATE TABLE public.consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.attempts(id) ON DELETE CASCADE,
  notice_version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  user_agent text,
  camera_permission text NOT NULL CHECK (camera_permission IN ('granted','denied')),
  withdrawn_at timestamptz
);
GRANT SELECT ON public.consents TO authenticated;
GRANT ALL ON public.consents TO service_role;
ALTER TABLE public.consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "consents read" ON public.consents FOR SELECT TO authenticated
  USING (public.owns_attempt(attempt_id) OR public.can_staff_attempt(attempt_id));

CREATE TABLE public.answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE RESTRICT,
  selected_option_id uuid REFERENCES public.question_options(id) ON DELETE RESTRICT,
  answer_text text,
  marked_for_review boolean NOT NULL DEFAULT false,
  awarded_marks numeric,
  client_saved_at timestamptz,
  server_saved_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);
GRANT SELECT ON public.answers TO authenticated;
GRANT ALL ON public.answers TO service_role;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "answers read" ON public.answers FOR SELECT TO authenticated
  USING (public.owns_attempt(attempt_id) OR public.can_staff_attempt(attempt_id));

CREATE TABLE public.proctoring_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  source text NOT NULL DEFAULT 'browser' CHECK (source IN ('browser','webcam','system')),
  severity text NOT NULL DEFAULT 'low' CHECK (severity IN ('info','low','medium','high')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  event_time timestamptz NOT NULL DEFAULT now(),
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','reviewed','dismissed','not_required')),
  reviewer_notes text,
  reviewed_by uuid,
  reviewed_at timestamptz
);
CREATE INDEX ON public.proctoring_events (attempt_id, event_time);
GRANT SELECT ON public.proctoring_events TO authenticated;
GRANT ALL ON public.proctoring_events TO service_role;
ALTER TABLE public.proctoring_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "events staff read" ON public.proctoring_events FOR SELECT TO authenticated
  USING (public.can_staff_attempt(attempt_id) OR public.owns_attempt(attempt_id));

CREATE TABLE public.ai_predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL UNIQUE REFERENCES public.proctoring_events(id) ON DELETE CASCADE,
  model_type text NOT NULL DEFAULT 'hybrid',
  prediction_label text NOT NULL,
  confidence numeric NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  risk_score numeric NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
  model_version text NOT NULL DEFAULT 'v1.0.0',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ai_predictions TO authenticated;
GRANT ALL ON public.ai_predictions TO service_role;
ALTER TABLE public.ai_predictions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ai staff read" ON public.ai_predictions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.proctoring_events pe WHERE pe.id = event_id AND public.can_staff_attempt(pe.attempt_id)));

CREATE TABLE public.evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.proctoring_events(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  mime_type text NOT NULL DEFAULT 'image/jpeg',
  captured_at timestamptz NOT NULL DEFAULT now(),
  retention_until timestamptz,
  legal_hold boolean NOT NULL DEFAULT false
);
CREATE INDEX ON public.evidence (retention_until, legal_hold);
GRANT SELECT ON public.evidence TO authenticated;
GRANT ALL ON public.evidence TO service_role;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY "evidence staff read" ON public.evidence FOR SELECT TO authenticated USING (public.can_staff_attempt(attempt_id));

CREATE TABLE public.results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.attempts(id) ON DELETE CASCADE,
  obtained_marks numeric NOT NULL,
  total_marks numeric NOT NULL,
  percentage numeric NOT NULL,
  grade text NOT NULL,
  passed boolean NOT NULL,
  graded_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  published_by uuid
);
GRANT SELECT ON public.results TO authenticated;
GRANT ALL ON public.results TO service_role;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "results read" ON public.results FOR SELECT TO authenticated
  USING (public.can_staff_attempt(attempt_id) OR (public.owns_attempt(attempt_id) AND published_at IS NOT NULL));

CREATE TABLE public.review_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.attempts(id) ON DELETE CASCADE,
  reviewer_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('cleared','flagged_confirmed')),
  notes text,
  decided_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.review_decisions TO authenticated;
GRANT ALL ON public.review_decisions TO service_role;
ALTER TABLE public.review_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "decisions read" ON public.review_decisions FOR SELECT TO authenticated
  USING (public.can_staff_attempt(attempt_id) OR (public.owns_attempt(attempt_id) AND EXISTS (SELECT 1 FROM public.results r WHERE r.attempt_id = review_decisions.attempt_id AND r.published_at IS NOT NULL)));

CREATE TABLE public.appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL UNIQUE REFERENCES public.review_decisions(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','upheld','overturned')),
  response_notes text,
  responded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);
GRANT SELECT ON public.appeals TO authenticated;
GRANT ALL ON public.appeals TO service_role;
ALTER TABLE public.appeals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "appeals read" ON public.appeals FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.can_staff_attempt(attempt_id));

CREATE TABLE public.retake_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_attempt_id uuid
);
GRANT SELECT ON public.retake_grants TO authenticated;
GRANT ALL ON public.retake_grants TO service_role;
ALTER TABLE public.retake_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "retake read" ON public.retake_grants FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.can_manage_exam(exam_id));

-- Lock exam questions once attempts exist (FR-21)
CREATE OR REPLACE FUNCTION public.guard_exam_questions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e uuid;
BEGIN
  _e := COALESCE(NEW.exam_id, OLD.exam_id);
  IF EXISTS (SELECT 1 FROM public.attempts WHERE exam_id = _e) THEN
    RAISE EXCEPTION 'EXAM_LOCKED: questions cannot change after students have started this exam';
  END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER trg_guard_exam_questions BEFORE INSERT OR UPDATE OR DELETE ON public.exam_questions FOR EACH ROW EXECUTE FUNCTION public.guard_exam_questions();

CREATE OR REPLACE FUNCTION public.sync_exam_total()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e uuid;
BEGIN
  _e := COALESCE(NEW.exam_id, OLD.exam_id);
  UPDATE public.exams SET total_marks = COALESCE((SELECT sum(marks) FROM public.exam_questions WHERE exam_id = _e),0) WHERE id = _e;
  RETURN NULL;
END $$;
CREATE TRIGGER trg_sync_exam_total AFTER INSERT OR UPDATE OR DELETE ON public.exam_questions FOR EACH ROW EXECUTE FUNCTION public.sync_exam_total();

-- ============ DOMAIN HELPERS ============
CREATE OR REPLACE FUNCTION public.setting(_key text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT setting_value FROM public.system_settings WHERE setting_key = _key
$$;

CREATE OR REPLACE FUNCTION public.grade_for(_pct numeric, _scale jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
BEGIN
  IF _pct >= COALESCE((_scale->>'A')::numeric,85) THEN RETURN 'A';
  ELSIF _pct >= COALESCE((_scale->>'B')::numeric,70) THEN RETURN 'B';
  ELSIF _pct >= COALESCE((_scale->>'C')::numeric,60) THEN RETURN 'C';
  ELSIF _pct >= COALESCE((_scale->>'D')::numeric,50) THEN RETURN 'D';
  ELSE RETURN 'F'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.recalc_risk(_attempt uuid)
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _snap jsonb; _b numeric := 0; _a numeric; _r int; _lvl text; _w jsonb; _k text; _n int;
  _bw numeric; _aw numeric; _status text;
BEGIN
  SELECT risk_config_snapshot, status INTO _snap, _status FROM public.attempts WHERE id = _attempt;
  _w := COALESCE(_snap->'risk_weights','{}'::jsonb);
  FOR _k IN SELECT jsonb_object_keys(_w) LOOP
    SELECT count(*) INTO _n FROM public.proctoring_events WHERE attempt_id = _attempt AND event_type = _k;
    _b := _b + COALESCE((_w->_k->>'w')::numeric,0) * LEAST(_n, COALESCE((_w->_k->>'c')::int,0));
  END LOOP;
  _b := LEAST(100, _b);
  SELECT avg(s) INTO _a FROM (
    SELECT p.risk_score s FROM public.ai_predictions p JOIN public.proctoring_events e ON e.id = p.event_id
    WHERE e.attempt_id = _attempt ORDER BY p.risk_score DESC LIMIT 3) t;
  _bw := COALESCE((_snap->>'browser_weight')::numeric, 0.6);
  _aw := COALESCE((_snap->>'ai_weight')::numeric, 0.4);
  IF _a IS NULL THEN _r := round(_b)::int;
  ELSE _r := LEAST(100, round(_bw*_b + _aw*_a))::int; END IF;
  IF _r <= COALESCE((_snap->>'low_max')::int,29) THEN _lvl := 'low';
  ELSIF _r <= COALESCE((_snap->>'medium_max')::int,59) THEN _lvl := 'medium';
  ELSE _lvl := 'high'; END IF;
  UPDATE public.attempts SET risk_score = _r, risk_level = _lvl, ai_fallback = (_a IS NULL),
    is_flagged = is_flagged OR (_r >= COALESCE((_snap->>'flag_threshold')::int,60)),
    status = CASE WHEN status = 'InProgress' AND _r >= COALESCE((_snap->>'flag_threshold')::int,60) THEN 'Flagged' ELSE status END
  WHERE id = _attempt;
  RETURN _r;
END $$;
REVOKE EXECUTE ON FUNCTION public.recalc_risk(uuid) FROM PUBLIC, anon, authenticated;

-- grade & finalize a submitted attempt
CREATE OR REPLACE FUNCTION public.finalize_attempt(_attempt uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts; _e public.exams; _obt numeric; _tot numeric; _pct numeric; _has_short boolean;
BEGIN
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt FOR UPDATE;
  IF _a.status NOT IN ('InProgress','Flagged') THEN RETURN; END IF;
  SELECT * INTO _e FROM public.exams WHERE id = _a.exam_id;
  UPDATE public.attempts SET status = 'Submitted', submitted_at = now(), submit_reason = _reason WHERE id = _attempt;
  -- objective grading (MCQ / TF) via server-side keys only
  UPDATE public.answers an SET awarded_marks = CASE WHEN o.is_correct THEN eq.marks ELSE 0 END
  FROM public.exam_questions eq, public.question_options o, public.questions q
  WHERE an.attempt_id = _attempt AND eq.exam_id = _a.exam_id AND eq.question_id = an.question_id
    AND o.id = an.selected_option_id AND q.id = an.question_id AND q.question_type <> 'short';
  SELECT EXISTS (SELECT 1 FROM public.exam_questions eq JOIN public.questions q ON q.id = eq.question_id WHERE eq.exam_id = _a.exam_id AND q.question_type = 'short') INTO _has_short;
  IF _has_short THEN
    UPDATE public.attempts SET status = 'PendingManualGrading' WHERE id = _attempt;
    RETURN;
  END IF;
  SELECT COALESCE(sum(awarded_marks),0) INTO _obt FROM public.answers WHERE attempt_id = _attempt;
  _tot := GREATEST(_e.total_marks, 0.0001);
  _pct := round((_obt / _tot) * 100, 2);
  INSERT INTO public.results (attempt_id, obtained_marks, total_marks, percentage, grade, passed)
  VALUES (_attempt, _obt, _e.total_marks, _pct, public.grade_for(_pct, _a.risk_config_snapshot->'grade_scale'), _pct >= _e.pass_percentage)
  ON CONFLICT (attempt_id) DO NOTHING;
  UPDATE public.attempts SET status = 'Graded' WHERE id = _attempt;
END $$;
REVOKE EXECUTE ON FUNCTION public.finalize_attempt(uuid,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.sweep_overdue_attempts()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _n int := 0;
BEGIN
  FOR _id IN SELECT id FROM public.attempts WHERE status IN ('InProgress','Flagged') AND final_cutoff_at < now() LOOP
    PERFORM public.finalize_attempt(_id, 'auto_submit_deadline');
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
GRANT EXECUTE ON FUNCTION public.sweep_overdue_attempts() TO authenticated;

-- ============ STUDENT RPCs ============
CREATE OR REPLACE FUNCTION public.start_attempt(_exam uuid, _camera text, _notice_version text, _user_agent text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e public.exams; _existing public.attempts; _completed int; _grant uuid; _snap jsonb; _id uuid;
  _deadline timestamptz; _order jsonb; _policy text; _no int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
  PERFORM public.sweep_overdue_attempts();
  SELECT * INTO _e FROM public.exams WHERE id = _exam;
  IF _e.id IS NULL OR _e.status <> 'published' THEN RAISE EXCEPTION 'EXAM_UNAVAILABLE: this exam is not published'; END IF;
  IF NOT public.is_enrolled(_e.course_id) THEN RAISE EXCEPTION 'NOT_ENROLLED: you are not enrolled in this course'; END IF;
  IF now() < _e.start_time THEN RAISE EXCEPTION 'EXAM_NOT_OPEN: this exam has not started yet'; END IF;
  IF now() > _e.end_time THEN RAISE EXCEPTION 'EXAM_CLOSED: this exam window has ended'; END IF;

  SELECT * INTO _existing FROM public.attempts WHERE exam_id = _exam AND student_id = auth.uid() AND status IN ('NotStarted','InProgress','Flagged') FOR UPDATE;
  IF _existing.id IS NOT NULL THEN
    INSERT INTO public.proctoring_events(attempt_id, event_type, source, severity, review_status) VALUES (_existing.id,'ATTEMPT_RESUMED','system','info','not_required');
    RETURN _existing.id;
  END IF;

  SELECT count(*) INTO _completed FROM public.attempts WHERE exam_id = _exam AND student_id = auth.uid();
  IF _completed > 0 THEN
    SELECT id INTO _grant FROM public.retake_grants WHERE exam_id = _exam AND student_id = auth.uid() AND used_attempt_id IS NULL ORDER BY created_at LIMIT 1;
    IF _grant IS NULL THEN RAISE EXCEPTION 'ALREADY_ATTEMPTED: you have already completed this exam'; END IF;
  END IF;

  _policy := COALESCE(public.setting('camera_policy')#>>'{}','block');
  IF _camera = 'denied' AND _policy = 'block' THEN
    RAISE EXCEPTION 'CAMERA_REQUIRED: camera access is required to start this exam. Allow camera permission and retry.';
  END IF;

  SELECT jsonb_build_object(
    'risk_weights', public.setting('risk_weights'),
    'flag_threshold', public.setting('flag_threshold'),
    'low_max', public.setting('low_max'),
    'medium_max', public.setting('medium_max'),
    'browser_weight', public.setting('browser_weight'),
    'ai_weight', public.setting('ai_weight'),
    'grade_scale', public.setting('grade_scale'),
    'camera_policy', to_jsonb(_policy),
    'capture_interval', public.setting('capture_interval')) INTO _snap;

  IF _e.shuffle_questions THEN
    SELECT COALESCE(jsonb_agg(question_id ORDER BY random()),'[]') INTO _order FROM public.exam_questions WHERE exam_id = _exam;
  ELSE
    SELECT COALESCE(jsonb_agg(question_id ORDER BY display_order),'[]') INTO _order FROM public.exam_questions WHERE exam_id = _exam;
  END IF;

  _deadline := LEAST(now() + make_interval(mins => _e.duration_minutes), _e.end_time);
  _no := _completed + 1;
  INSERT INTO public.attempts (exam_id, student_id, attempt_no, status, risk_config_snapshot, question_order, started_at, deadline_at, final_cutoff_at)
  VALUES (_exam, auth.uid(), _no, 'InProgress', _snap, _order, now(), _deadline, _deadline + interval '30 seconds')
  RETURNING id INTO _id;

  INSERT INTO public.consents (attempt_id, notice_version, user_agent, camera_permission) VALUES (_id, _notice_version, left(_user_agent,400), _camera);
  IF _camera = 'denied' THEN
    INSERT INTO public.proctoring_events(attempt_id, event_type, source, severity) VALUES (_id,'CAMERA_DENIED','webcam','medium');
    PERFORM public.recalc_risk(_id);
  END IF;
  IF _grant IS NOT NULL THEN UPDATE public.retake_grants SET used_attempt_id = _id WHERE id = _grant; END IF;
  RETURN _id;
END $$;
GRANT EXECUTE ON FUNCTION public.start_attempt(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_attempt_paper(_attempt uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts; _e public.exams; _q jsonb; _course public.courses;
BEGIN
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt;
  IF _a.id IS NULL OR _a.student_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _a.status IN ('InProgress','Flagged') AND _a.final_cutoff_at < now() THEN
    PERFORM public.finalize_attempt(_attempt,'auto_submit_deadline');
    SELECT * INTO _a FROM public.attempts WHERE id = _attempt;
  END IF;
  SELECT * INTO _e FROM public.exams WHERE id = _a.exam_id;
  SELECT * INTO _course FROM public.courses WHERE id = _e.course_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', q.id, 'text', q.question_text, 'type', q.question_type, 'topic', q.topic, 'marks', eq.marks,
      'selected', an.selected_option_id, 'answer_text', an.answer_text, 'marked', COALESCE(an.marked_for_review,false),
      'options', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text)
                   ORDER BY CASE WHEN _e.shuffle_options THEN md5(_attempt::text || o.id::text) ELSE lpad(o.sort_order::text,6,'0') END),'[]')
                  FROM public.question_options o WHERE o.question_id = q.id)
    ) ORDER BY ord.idx), '[]') INTO _q
  FROM jsonb_array_elements_text(_a.question_order) WITH ORDINALITY AS ord(qid, idx)
  JOIN public.questions q ON q.id = ord.qid::uuid
  JOIN public.exam_questions eq ON eq.exam_id = _e.id AND eq.question_id = q.id
  LEFT JOIN public.answers an ON an.attempt_id = _attempt AND an.question_id = q.id;
  RETURN jsonb_build_object(
    'attempt', jsonb_build_object('id', _a.id, 'status', _a.status, 'started_at', _a.started_at, 'deadline_at', _a.deadline_at,
       'final_cutoff_at', _a.final_cutoff_at, 'submitted_at', _a.submitted_at, 'attempt_no', _a.attempt_no,
       'capture_interval', COALESCE((_a.risk_config_snapshot->>'capture_interval')::int,10),
       'camera_policy', _a.risk_config_snapshot->>'camera_policy', 'server_now', now()),
    'exam', jsonb_build_object('id', _e.id, 'title', _e.title, 'course_code', _course.course_code, 'course_name', _course.course_name,
       'total_marks', _e.total_marks, 'duration_minutes', _e.duration_minutes, 'instructions', _e.instructions),
    'questions', _q);
END $$;
GRANT EXECUTE ON FUNCTION public.get_attempt_paper(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.server_time()
RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT now() $$;
GRANT EXECUTE ON FUNCTION public.server_time() TO authenticated;

CREATE OR REPLACE FUNCTION public.save_answer(_attempt uuid, _question uuid, _option uuid, _answer_text text, _marked boolean, _client_saved_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts;
BEGIN
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt;
  IF _a.id IS NULL OR _a.student_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _a.status NOT IN ('InProgress','Flagged') THEN RAISE EXCEPTION 'ATTEMPT_LOCKED: answers are read-only after submission (409)'; END IF;
  IF now() > _a.final_cutoff_at THEN RAISE EXCEPTION 'ATTEMPT_LOCKED: final cutoff passed (409)'; END IF;
  IF now() > _a.deadline_at AND COALESCE(_client_saved_at, now()) > _a.deadline_at THEN
    RAISE EXCEPTION 'ATTEMPT_LOCKED: answer saved after the deadline (409)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.exam_questions WHERE exam_id = _a.exam_id AND question_id = _question) THEN
    RAISE EXCEPTION 'INVALID_QUESTION';
  END IF;
  IF _option IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.question_options WHERE id = _option AND question_id = _question) THEN
    RAISE EXCEPTION 'INVALID_OPTION: option does not belong to question';
  END IF;
  INSERT INTO public.answers (attempt_id, question_id, selected_option_id, answer_text, marked_for_review, client_saved_at, server_saved_at)
  VALUES (_attempt, _question, _option, _answer_text, COALESCE(_marked,false), _client_saved_at, now())
  ON CONFLICT (attempt_id, question_id) DO UPDATE SET selected_option_id = EXCLUDED.selected_option_id,
    answer_text = EXCLUDED.answer_text, marked_for_review = EXCLUDED.marked_for_review,
    client_saved_at = EXCLUDED.client_saved_at, server_saved_at = now();
  RETURN jsonb_build_object('ok', true, 'server_saved_at', now());
END $$;
GRANT EXECUTE ON FUNCTION public.save_answer(uuid,uuid,uuid,text,boolean,timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.log_proctoring_event(_attempt uuid, _type text, _source text, _severity text, _metadata jsonb, _evidence_path text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts; _id uuid; _recent int; _r int; _review text;
BEGIN
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt;
  IF _a.id IS NULL OR _a.student_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _a.status NOT IN ('InProgress','Flagged') THEN RETURN jsonb_build_object('accepted', false, 'reason','attempt_closed'); END IF;
  SELECT count(*) INTO _recent FROM public.proctoring_events WHERE attempt_id = _attempt AND event_time > now() - interval '1 minute';
  IF _recent >= 60 THEN RETURN jsonb_build_object('accepted', false, 'reason','rate_limited'); END IF;
  IF _type NOT IN ('TAB_SWITCH','WINDOW_BLUR','WINDOW_FOCUS','FULLSCREEN_EXIT','FULLSCREEN_ENTER','NO_FACE_DETECTED','MULTIPLE_FACES_DETECTED','CAMERA_LOST','CAMERA_RESTORED','BASELINE_CAPTURED','BASELINE_FAILED','CLIPBOARD_ATTEMPT','CONNECTION_LOST','CONNECTION_RESTORED','AI_UNAVAILABLE') THEN
    RAISE EXCEPTION 'INVALID_EVENT_TYPE';
  END IF;
  _review := CASE WHEN _type IN ('WINDOW_FOCUS','FULLSCREEN_ENTER','CAMERA_RESTORED','BASELINE_CAPTURED','CONNECTION_RESTORED','AI_UNAVAILABLE') THEN 'not_required' ELSE 'pending' END;
  INSERT INTO public.proctoring_events (attempt_id, event_type, source, severity, metadata, review_status)
  VALUES (_attempt, _type, COALESCE(_source,'browser'), COALESCE(_severity,'low'), COALESCE(_metadata,'{}'::jsonb), _review)
  RETURNING id INTO _id;
  IF _evidence_path IS NOT NULL AND _evidence_path LIKE (_attempt::text || '/%') THEN
    INSERT INTO public.evidence (event_id, attempt_id, storage_path) VALUES (_id, _attempt, _evidence_path);
  END IF;
  _r := public.recalc_risk(_attempt);
  RETURN jsonb_build_object('accepted', true, 'event_id', _id);
END $$;
GRANT EXECUTE ON FUNCTION public.log_proctoring_event(uuid,text,text,text,jsonb,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_attempt(_attempt uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts;
BEGIN
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt;
  IF _a.id IS NULL OR _a.student_id <> auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _a.status IN ('InProgress','Flagged') THEN
    PERFORM public.finalize_attempt(_attempt, CASE WHEN now() > _a.deadline_at THEN 'auto_submit_deadline' ELSE 'manual' END);
  END IF;
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt;
  RETURN jsonb_build_object('status', _a.status, 'submitted_at', _a.submitted_at);
END $$;
GRANT EXECUTE ON FUNCTION public.submit_attempt(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.withdraw_camera_consent(_attempt uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.owns_attempt(_attempt) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.consents SET withdrawn_at = now() WHERE attempt_id = _attempt AND withdrawn_at IS NULL;
  INSERT INTO public.proctoring_events(attempt_id, event_type, source, severity, metadata) VALUES (_attempt,'CAMERA_LOST','webcam','medium','{"reason":"consent_withdrawn"}');
  PERFORM public.recalc_risk(_attempt);
END $$;
GRANT EXECUTE ON FUNCTION public.withdraw_camera_consent(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_appeal(_attempt uuid, _reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d public.review_decisions; _r public.results; _id uuid; _teacher uuid;
BEGIN
  IF NOT public.owns_attempt(_attempt) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF length(trim(COALESCE(_reason,''))) < 10 THEN RAISE EXCEPTION 'REASON_TOO_SHORT: please explain your appeal (min 10 characters)'; END IF;
  SELECT * INTO _d FROM public.review_decisions WHERE attempt_id = _attempt;
  IF _d.id IS NULL OR _d.decision <> 'flagged_confirmed' THEN RAISE EXCEPTION 'NOT_APPEALABLE: only confirmed flags can be appealed'; END IF;
  SELECT * INTO _r FROM public.results WHERE attempt_id = _attempt;
  IF _r.published_at IS NULL OR now() > _r.published_at + interval '7 days' THEN RAISE EXCEPTION 'APPEAL_WINDOW_CLOSED: appeals are allowed within 7 days of publication'; END IF;
  IF EXISTS (SELECT 1 FROM public.appeals WHERE decision_id = _d.id) THEN RAISE EXCEPTION 'APPEAL_EXISTS: only one appeal is allowed'; END IF;
  INSERT INTO public.appeals (decision_id, attempt_id, student_id, reason) VALUES (_d.id, _attempt, auth.uid(), _reason) RETURNING id INTO _id;
  SELECT c.teacher_id INTO _teacher FROM public.attempts a JOIN public.exams e ON e.id = a.exam_id JOIN public.courses c ON c.id = e.course_id WHERE a.id = _attempt;
  PERFORM public.notify(_teacher, 'appeal', 'New appeal submitted', 'A student submitted an appeal against a confirmed integrity flag.');
  PERFORM public.write_audit('appeal.submitted','attempt',_attempt::text, jsonb_build_object('appeal_id',_id));
  RETURN _id;
END $$;
GRANT EXECUTE ON FUNCTION public.submit_appeal(uuid,text) TO authenticated;

-- ============ TEACHER RPCs ============
CREATE OR REPLACE FUNCTION public.publish_exam(_exam uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _e public.exams; _s uuid;
BEGIN
  IF NOT public.can_manage_exam(_exam) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO _e FROM public.exams WHERE id = _exam;
  IF NOT EXISTS (SELECT 1 FROM public.exam_questions WHERE exam_id = _exam) THEN RAISE EXCEPTION 'NO_QUESTIONS: add at least one question before publishing'; END IF;
  IF _e.end_time <= _e.start_time THEN RAISE EXCEPTION 'INVALID_WINDOW: end time must be after start time'; END IF;
  IF _e.duration_minutes > EXTRACT(EPOCH FROM (_e.end_time - _e.start_time))/60 THEN RAISE EXCEPTION 'INVALID_WINDOW: duration exceeds the exam window'; END IF;
  UPDATE public.exams SET status = 'published' WHERE id = _exam;
  FOR _s IN SELECT student_id FROM public.enrollments WHERE course_id = _e.course_id LOOP
    PERFORM public.notify(_s, 'exam', 'New exam published', _e.title || ' is scheduled for ' || to_char(_e.start_time AT TIME ZONE 'UTC','Mon DD, HH24:MI') || ' UTC.');
  END LOOP;
  PERFORM public.write_audit('exam.published','exam',_exam::text,'{}');
END $$;
GRANT EXECUTE ON FUNCTION public.publish_exam(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_attempt_result(_attempt uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts; _days int; _title text;
BEGIN
  IF NOT public.can_staff_attempt(_attempt) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt FOR UPDATE;
  IF _a.status = 'Published' THEN RETURN 'already_published'; END IF;
  IF _a.status = 'Graded' AND _a.is_flagged THEN RAISE EXCEPTION 'REVIEW_REQUIRED: flagged attempts must be reviewed before publishing'; END IF;
  IF _a.status NOT IN ('Graded','Reviewed') THEN RAISE EXCEPTION 'NOT_READY: attempt must be graded first'; END IF;
  _days := COALESCE((public.setting('retention_days')#>>'{}')::int, 30);
  UPDATE public.results SET published_at = now(), published_by = auth.uid() WHERE attempt_id = _attempt;
  UPDATE public.attempts SET status = 'Published' WHERE id = _attempt;
  UPDATE public.evidence SET retention_until = now() + make_interval(days => _days) WHERE attempt_id = _attempt;
  SELECT e.title INTO _title FROM public.exams e WHERE e.id = _a.exam_id;
  PERFORM public.notify(_a.student_id, 'result', 'Result published', 'Your result for ' || _title || ' is now available.');
  PERFORM public.write_audit('result.published','attempt',_attempt::text,'{}');
  RETURN 'published';
END $$;
GRANT EXECUTE ON FUNCTION public.publish_attempt_result(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_exam_results(_exam uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _p int := 0; _b int := 0;
BEGIN
  IF NOT public.can_manage_exam(_exam) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  PERFORM public.sweep_overdue_attempts();
  FOR _id IN SELECT id FROM public.attempts WHERE exam_id = _exam AND ((status = 'Graded' AND NOT is_flagged) OR status = 'Reviewed') LOOP
    PERFORM public.publish_attempt_result(_id); _p := _p + 1;
  END LOOP;
  SELECT count(*) INTO _b FROM public.attempts WHERE exam_id = _exam AND status IN ('Graded','PendingManualGrading','Submitted') ;
  RETURN jsonb_build_object('published', _p, 'blocked', _b);
END $$;
GRANT EXECUTE ON FUNCTION public.publish_exam_results(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_review(_attempt uuid, _decision text, _notes text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts;
BEGIN
  IF NOT public.can_staff_attempt(_attempt) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _decision NOT IN ('cleared','flagged_confirmed') THEN RAISE EXCEPTION 'INVALID_DECISION'; END IF;
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt FOR UPDATE;
  IF _a.status <> 'Graded' THEN RAISE EXCEPTION 'NOT_REVIEWABLE: attempt must be in Graded state (current: %)', _a.status; END IF;
  INSERT INTO public.review_decisions (attempt_id, reviewer_id, decision, notes) VALUES (_attempt, auth.uid(), _decision, _notes);
  UPDATE public.attempts SET status = 'Reviewed' WHERE id = _attempt;
  UPDATE public.proctoring_events SET review_status = 'reviewed', reviewed_by = auth.uid(), reviewed_at = now() WHERE attempt_id = _attempt AND review_status = 'pending';
  PERFORM public.notify(_a.student_id, 'review', 'Integrity review completed', 'A teacher completed the integrity review of your attempt.');
  PERFORM public.write_audit('review.decision','attempt',_attempt::text, jsonb_build_object('decision',_decision));
END $$;
GRANT EXECUTE ON FUNCTION public.record_review(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_event(_event uuid, _status text, _notes text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _att uuid;
BEGIN
  SELECT attempt_id INTO _att FROM public.proctoring_events WHERE id = _event;
  IF _att IS NULL OR NOT public.can_staff_attempt(_att) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _status NOT IN ('reviewed','dismissed','pending') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  UPDATE public.proctoring_events SET review_status = _status, reviewer_notes = _notes, reviewed_by = auth.uid(), reviewed_at = now() WHERE id = _event;
  PERFORM public.write_audit('event.reviewed','proctoring_event',_event::text, jsonb_build_object('status',_status));
END $$;
GRANT EXECUTE ON FUNCTION public.review_event(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.grant_retake(_exam uuid, _student uuid, _reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _title text;
BEGIN
  IF NOT public.can_manage_exam(_exam) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF length(trim(COALESCE(_reason,''))) < 3 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
  INSERT INTO public.retake_grants (exam_id, student_id, granted_by, reason) VALUES (_exam, _student, auth.uid(), _reason) RETURNING id INTO _id;
  SELECT title INTO _title FROM public.exams WHERE id = _exam;
  PERFORM public.notify(_student, 'exam', 'Retake granted', 'You have been granted a retake for ' || _title || '.');
  PERFORM public.write_audit('retake.granted','exam',_exam::text, jsonb_build_object('student',_student,'reason',_reason));
  RETURN _id;
END $$;
GRANT EXECUTE ON FUNCTION public.grant_retake(uuid,uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.grade_short_answers(_attempt uuid, _marks jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _a public.attempts; _e public.exams; _k text; _obt numeric; _pct numeric;
BEGIN
  IF NOT public.can_staff_attempt(_attempt) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  SELECT * INTO _a FROM public.attempts WHERE id = _attempt FOR UPDATE;
  IF _a.status <> 'PendingManualGrading' THEN RAISE EXCEPTION 'NOT_PENDING'; END IF;
  SELECT * INTO _e FROM public.exams WHERE id = _a.exam_id;
  FOR _k IN SELECT jsonb_object_keys(_marks) LOOP
    UPDATE public.answers SET awarded_marks = LEAST((_marks->>_k)::numeric, (SELECT marks FROM public.exam_questions WHERE exam_id = _a.exam_id AND question_id = _k::uuid))
    WHERE attempt_id = _attempt AND question_id = _k::uuid;
  END LOOP;
  SELECT COALESCE(sum(awarded_marks),0) INTO _obt FROM public.answers WHERE attempt_id = _attempt;
  _pct := round((_obt / GREATEST(_e.total_marks,0.0001)) * 100, 2);
  INSERT INTO public.results (attempt_id, obtained_marks, total_marks, percentage, grade, passed)
  VALUES (_attempt, _obt, _e.total_marks, _pct, public.grade_for(_pct, _a.risk_config_snapshot->'grade_scale'), _pct >= _e.pass_percentage)
  ON CONFLICT (attempt_id) DO UPDATE SET obtained_marks = EXCLUDED.obtained_marks, percentage = EXCLUDED.percentage, grade = EXCLUDED.grade, passed = EXCLUDED.passed, graded_at = now();
  UPDATE public.attempts SET status = 'Graded' WHERE id = _attempt;
  PERFORM public.write_audit('attempt.manual_graded','attempt',_attempt::text,'{}');
END $$;
GRANT EXECUTE ON FUNCTION public.grade_short_answers(uuid,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_appeal(_appeal uuid, _status text, _notes text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _ap public.appeals;
BEGIN
  SELECT * INTO _ap FROM public.appeals WHERE id = _appeal;
  IF _ap.id IS NULL OR NOT public.can_staff_attempt(_ap.attempt_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  IF _status NOT IN ('upheld','overturned') THEN RAISE EXCEPTION 'INVALID_STATUS'; END IF;
  IF _ap.status <> 'pending' THEN RAISE EXCEPTION 'ALREADY_RESPONDED'; END IF;
  UPDATE public.appeals SET status = _status, response_notes = _notes, responded_by = auth.uid(), responded_at = now() WHERE id = _appeal;
  PERFORM public.notify(_ap.student_id, 'appeal', 'Appeal outcome', 'Your appeal was ' || _status || '.');
  PERFORM public.write_audit('appeal.responded','appeal',_appeal::text, jsonb_build_object('status',_status));
END $$;
GRANT EXECUTE ON FUNCTION public.respond_appeal(uuid,text,text) TO authenticated;

-- ============ ADMIN RPCs ============
CREATE OR REPLACE FUNCTION public.update_setting(_key text, _value jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  INSERT INTO public.system_settings (setting_key, setting_value, updated_by, updated_at) VALUES (_key, _value, auth.uid(), now())
  ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_by = auth.uid(), updated_at = now();
  PERFORM public.write_audit('settings.updated','setting',_key, jsonb_build_object('value',_value));
END $$;
GRANT EXECUTE ON FUNCTION public.update_setting(text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_legal_hold(_attempt uuid, _hold boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  UPDATE public.attempts SET legal_hold = _hold WHERE id = _attempt;
  UPDATE public.evidence SET legal_hold = _hold WHERE attempt_id = _attempt;
  PERFORM public.write_audit(CASE WHEN _hold THEN 'legal_hold.applied' ELSE 'legal_hold.released' END,'attempt',_attempt::text,'{}');
END $$;
GRANT EXECUTE ON FUNCTION public.set_legal_hold(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.purge_expired_evidence()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _paths jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  WITH d AS (DELETE FROM public.evidence WHERE retention_until IS NOT NULL AND retention_until < now() AND NOT legal_hold RETURNING storage_path)
  SELECT COALESCE(jsonb_agg(storage_path),'[]') INTO _paths FROM d;
  PERFORM public.write_audit('evidence.purged','evidence',NULL, jsonb_build_object('count', jsonb_array_length(_paths)));
  RETURN _paths;
END $$;
GRANT EXECUTE ON FUNCTION public.purge_expired_evidence() TO authenticated;

CREATE OR REPLACE FUNCTION public.log_evidence_view(_evidence uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _att uuid;
BEGIN
  SELECT attempt_id INTO _att FROM public.evidence WHERE id = _evidence;
  IF _att IS NULL OR NOT public.can_staff_attempt(_att) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  PERFORM public.write_audit('evidence.viewed','evidence',_evidence::text,'{}');
END $$;
GRANT EXECUTE ON FUNCTION public.log_evidence_view(uuid) TO authenticated;

-- ============ STORAGE POLICIES (evidence bucket) ============
CREATE POLICY "evidence upload own attempt" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'evidence' AND public.owns_attempt(((storage.foldername(name))[1])::uuid));
CREATE POLICY "evidence staff read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'evidence' AND public.can_staff_attempt(((storage.foldername(name))[1])::uuid));
CREATE POLICY "evidence admin delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'evidence' AND public.has_role(auth.uid(),'admin'));

-- ============ DEFAULT SETTINGS ============
INSERT INTO public.system_settings (setting_key, setting_value) VALUES
 ('risk_weights', '{"MULTIPLE_FACES_DETECTED":{"w":15,"c":4},"CAMERA_DENIED":{"w":15,"c":1},"NO_FACE_DETECTED":{"w":10,"c":5},"CAMERA_LOST":{"w":10,"c":3},"FULLSCREEN_EXIT":{"w":8,"c":4},"TAB_SWITCH":{"w":5,"c":6},"CLIPBOARD_ATTEMPT":{"w":3,"c":5},"WINDOW_BLUR":{"w":2,"c":5}}'),
 ('flag_threshold','60'), ('low_max','29'), ('medium_max','59'),
 ('browser_weight','0.6'), ('ai_weight','0.4'),
 ('capture_interval','10'), ('camera_policy','"block"'),
 ('grade_scale','{"A":85,"B":70,"C":60,"D":50}'),
 ('retention_days','30'), ('otp_enabled','false'),
 ('institution','{"name":"Apex State University","code":"ASU-8042","timezone":"UTC","contact":"exams@apex.edu"}'),
 ('notifications','{"exam_published":true,"result_published":true,"review_decision":true,"appeal_outcome":true,"email":false}');
