CREATE OR REPLACE FUNCTION public.set_user_access(_target uuid, _role public.app_role, _status text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF _target = auth.uid() AND (_role <> 'admin' OR _status = 'inactive') THEN RAISE EXCEPTION 'Cannot remove your own administrator access'; END IF;
 PERFORM 1 FROM public.profiles WHERE id = _target FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account not found'; END IF;
 IF _status IS NOT NULL AND _status NOT IN ('active','inactive') THEN RAISE EXCEPTION 'Invalid account status'; END IF;
 DELETE FROM public.user_roles WHERE user_id = _target;
 INSERT INTO public.user_roles(user_id,role) VALUES (_target,_role);
 IF _status IS NOT NULL THEN UPDATE public.profiles SET status = _status WHERE id = _target; END IF;
 PERFORM public.write_audit('user.access_updated','user',_target::text,jsonb_build_object('role',_role,'status',_status));
END $$;
REVOKE ALL ON FUNCTION public.set_user_access(uuid,public.app_role,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_access(uuid,public.app_role,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_staff_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF TG_TABLE_NAME = 'courses' THEN
  IF NOT public.has_role(NEW.teacher_id,'teacher') THEN RAISE EXCEPTION 'Assign an authorized teacher'; END IF;
 ELSE
  IF NOT public.has_role(NEW.student_id,'student') THEN RAISE EXCEPTION 'Only student accounts can be enrolled'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER staff_course_assignment BEFORE INSERT OR UPDATE OF teacher_id ON public.courses FOR EACH ROW EXECUTE FUNCTION public.guard_staff_assignment();
CREATE TRIGGER student_enrollment_assignment BEFORE INSERT ON public.enrollments FOR EACH ROW EXECUTE FUNCTION public.guard_staff_assignment();

CREATE OR REPLACE FUNCTION public.guard_question_lock()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _q uuid;
BEGIN
 IF TG_TABLE_NAME = 'questions' THEN _q := OLD.id; ELSE _q := CASE WHEN TG_OP = 'INSERT' THEN NEW.question_id ELSE OLD.question_id END; END IF;
 PERFORM e.id FROM public.exams e JOIN public.exam_questions eq ON eq.exam_id=e.id WHERE eq.question_id=_q ORDER BY e.id FOR UPDATE OF e;
 IF EXISTS (SELECT 1 FROM public.exam_questions eq JOIN public.attempts a ON a.exam_id=eq.exam_id WHERE eq.question_id=_q) THEN RAISE EXCEPTION 'Question locked: an exam attempt has started'; END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER questions_attempt_lock BEFORE UPDATE OR DELETE ON public.questions FOR EACH ROW EXECUTE FUNCTION public.guard_question_lock();
CREATE TRIGGER options_attempt_lock BEFORE INSERT OR UPDATE OR DELETE ON public.question_options FOR EACH ROW EXECUTE FUNCTION public.guard_question_lock();

CREATE OR REPLACE FUNCTION public.save_staff_question(_question jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid := NULLIF(_question->>'id','')::uuid; _course uuid := (_question->>'course_id')::uuid; _type text := _question->>'question_type'; _opts jsonb := COALESCE(_question->'options','[]'); _opt jsonb; _idx int := 0;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR (public.has_role(auth.uid(),'teacher') AND public.is_course_teacher(_course))) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF _id IS NOT NULL AND NOT public.can_manage_question(_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF length(trim(_question->>'question_text')) < 1 OR (_question->>'marks')::numeric <= 0 THEN RAISE EXCEPTION 'Question text and positive marks required'; END IF;
 IF _type NOT IN ('mcq','true_false','short') THEN RAISE EXCEPTION 'Invalid question type'; END IF;
 IF _type <> 'short' THEN
  IF jsonb_array_length(_opts) < 2 OR jsonb_array_length(_opts) > 6 THEN RAISE EXCEPTION 'Use 2 to 6 options'; END IF;
  IF _type = 'true_false' AND jsonb_array_length(_opts) <> 2 THEN RAISE EXCEPTION 'True/False requires two options'; END IF;
  IF (SELECT count(*) FROM jsonb_array_elements(_opts) o WHERE (o->>'is_correct')::boolean) <> 1 THEN RAISE EXCEPTION 'Select exactly one correct answer'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_opts) o WHERE COALESCE(length(trim(o->>'option_text')),0)=0) THEN RAISE EXCEPTION 'All options need text'; END IF;
 END IF;
 IF _id IS NULL THEN
  INSERT INTO public.questions(course_id,question_type,question_text,topic,difficulty,marks,created_by) VALUES (_course,_type,trim(_question->>'question_text'),NULLIF(_question->>'topic',''),_question->>'difficulty',(_question->>'marks')::numeric,auth.uid()) RETURNING id INTO _id;
 ELSE
  UPDATE public.questions SET course_id=_course,question_type=_type,question_text=trim(_question->>'question_text'),topic=NULLIF(_question->>'topic',''),difficulty=_question->>'difficulty',marks=(_question->>'marks')::numeric WHERE id=_id;
  DELETE FROM public.question_options WHERE question_id=_id;
 END IF;
 IF _type <> 'short' THEN
  FOR _opt IN SELECT value FROM jsonb_array_elements(_opts) LOOP
   _idx := _idx+1;
   INSERT INTO public.question_options(question_id,option_text,is_correct,sort_order) VALUES (_id,trim(_opt->>'option_text'),(_opt->>'is_correct')::boolean,_idx);
  END LOOP;
 END IF;
 PERFORM public.write_audit('question.saved','question',_id::text,'{}');
 RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.save_staff_question(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_staff_question(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.guard_exam_structure()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _exam uuid;
BEGIN
 IF TG_TABLE_NAME = 'exams' THEN
  _exam := OLD.id;
  IF TG_OP = 'UPDATE' AND (NEW.course_id,NEW.title,NEW.description,NEW.instructions,NEW.start_time,NEW.end_time,NEW.duration_minutes,NEW.pass_percentage,NEW.shuffle_questions,NEW.shuffle_options,NEW.total_marks) IS NOT DISTINCT FROM (OLD.course_id,OLD.title,OLD.description,OLD.instructions,OLD.start_time,OLD.end_time,OLD.duration_minutes,OLD.pass_percentage,OLD.shuffle_questions,OLD.shuffle_options,OLD.total_marks) THEN RETURN NEW; END IF;
 ELSE
  _exam := CASE WHEN TG_OP='INSERT' THEN NEW.exam_id ELSE OLD.exam_id END;
 END IF;
 PERFORM id FROM public.exams WHERE id=_exam FOR UPDATE;
 IF EXISTS (SELECT 1 FROM public.attempts WHERE exam_id=_exam) THEN RAISE EXCEPTION 'Exam locked: an attempt has started'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER exams_structure_lock BEFORE UPDATE OR DELETE ON public.exams FOR EACH ROW EXECUTE FUNCTION public.guard_exam_structure();
CREATE TRIGGER mapping_structure_lock BEFORE INSERT OR UPDATE OR DELETE ON public.exam_questions FOR EACH ROW EXECUTE FUNCTION public.guard_exam_structure();

CREATE OR REPLACE FUNCTION public.save_staff_exam(_exam jsonb, _publish boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid := NULLIF(_exam->>'id','')::uuid; _course uuid := (_exam->>'course_id')::uuid; _q uuid; _idx int := 0; _start timestamptz := (_exam->>'start_time')::timestamptz; _end timestamptz := (_exam->>'end_time')::timestamptz; _duration int := (_exam->>'duration_minutes')::int;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR (public.has_role(auth.uid(),'teacher') AND public.is_course_teacher(_course))) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 IF _id IS NOT NULL THEN
  IF NOT public.can_manage_exam(_id) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
  PERFORM id FROM public.exams WHERE id=_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.attempts WHERE exam_id=_id) THEN RAISE EXCEPTION 'Exam locked: an attempt has started'; END IF;
 END IF;
 IF COALESCE(length(trim(_exam->>'title')),0)=0 OR _duration <= 0 OR _end <= _start OR _duration > EXTRACT(EPOCH FROM (_end-_start))/60 THEN RAISE EXCEPTION 'Enter a title and valid examination window'; END IF;
 IF (_exam->>'pass_percentage')::numeric NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Pass percentage must be 1 to 100'; END IF;
 IF _id IS NULL THEN
  INSERT INTO public.exams(course_id,created_by,title,start_time,end_time,duration_minutes) VALUES (_course,auth.uid(),trim(_exam->>'title'),_start,_end,_duration) RETURNING id INTO _id;
 END IF;
 UPDATE public.exams SET course_id=_course,title=trim(_exam->>'title'),description=NULLIF(_exam->>'description',''),instructions=NULLIF(_exam->>'instructions',''),start_time=_start,end_time=_end,duration_minutes=_duration,pass_percentage=(_exam->>'pass_percentage')::numeric,shuffle_questions=COALESCE((_exam->>'shuffle_questions')::boolean,true),shuffle_options=COALESCE((_exam->>'shuffle_options')::boolean,true) WHERE id=_id;
 DELETE FROM public.exam_questions WHERE exam_id=_id;
 FOR _q IN SELECT value::uuid FROM jsonb_array_elements_text(COALESCE(_exam->'question_ids','[]')) LOOP
  IF NOT EXISTS (SELECT 1 FROM public.questions WHERE id=_q AND course_id=_course) THEN RAISE EXCEPTION 'Questions must belong to the selected course'; END IF;
  _idx := _idx+1;
  INSERT INTO public.exam_questions(exam_id,question_id,marks,display_order) SELECT _id,id,marks,_idx FROM public.questions WHERE id=_q;
 END LOOP;
 IF _publish THEN PERFORM public.publish_exam(_id); END IF;
 PERFORM public.write_audit('exam.saved','exam',_id::text,'{}');
 RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.save_staff_exam(jsonb,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_staff_exam(jsonb,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.duplicate_staff_exam(_source uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _e public.exams;
BEGIN
 IF NOT public.can_manage_exam(_source) THEN RAISE EXCEPTION 'FORBIDDEN'; END IF;
 SELECT * INTO _e FROM public.exams WHERE id=_source FOR SHARE;
 INSERT INTO public.exams(course_id,created_by,title,description,instructions,start_time,end_time,duration_minutes,pass_percentage,shuffle_questions,shuffle_options,status) VALUES (_e.course_id,auth.uid(),_e.title||' (Copy)',_e.description,_e.instructions,_e.start_time,_e.end_time,_e.duration_minutes,_e.pass_percentage,_e.shuffle_questions,_e.shuffle_options,'draft') RETURNING id INTO _id;
 INSERT INTO public.exam_questions(exam_id,question_id,marks,display_order) SELECT _id,question_id,marks,display_order FROM public.exam_questions WHERE exam_id=_source;
 PERFORM public.write_audit('exam.duplicated','exam',_id::text,jsonb_build_object('source',_source));
 RETURN _id;
END $$;
REVOKE ALL ON FUNCTION public.duplicate_staff_exam(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.duplicate_staff_exam(uuid) TO authenticated;