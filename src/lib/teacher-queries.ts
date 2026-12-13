import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatFriendlyError } from "@/lib/friendly-errors";

export function staffWorkspaceQuery(userId: string, isAdmin: boolean) {
  return queryOptions({
    queryKey: ["staff", "workspace", userId, isAdmin],
    queryFn: async () => {
      await supabase.rpc("sweep_overdue_attempts");
      const coursesQ = isAdmin
        ? supabase.from("courses").select("*, teacher:profiles!courses_teacher_id_fkey(id, full_name, user_code, email)").order("created_at", { ascending: false })
        : supabase.from("courses").select("*, teacher:profiles!courses_teacher_id_fkey(id, full_name, user_code, email)").eq("teacher_id", userId).order("created_at", { ascending: false });

      const [coursesRes, examsRes, questionsRes, attemptsRes, eventsRes, resultsRes, decisionsRes, appealsRes, enrollRes, evidenceRes, aiRes, profilesRes, userRolesRes] =
        await Promise.all([
          coursesQ,
          supabase.from("exams").select("*").order("created_at", { ascending: false }),
          supabase.from("questions").select("*, question_options(*)").order("created_at", { ascending: false }),
          supabase.from("attempts").select("*, student:profiles!attempts_student_id_fkey(id, full_name, email, user_code, department, semester)").order("created_at", { ascending: false }),
          supabase.from("proctoring_events").select("*").order("event_time", { ascending: false }).limit(300),
          supabase.from("results").select("*"),
          supabase.from("review_decisions").select("*"),
          supabase.from("appeals").select("*").order("created_at", { ascending: false }),
          supabase.from("enrollments").select("*, student:profiles!enrollments_student_id_fkey(id, full_name, email, user_code, department, semester)"),
          supabase.from("evidence").select("*"),
          supabase.from("ai_predictions").select("*"),
          supabase.from("profiles").select("id, full_name, email, user_code, department, semester, status, created_at"),
          supabase.from("user_roles").select("user_id, role"),
        ]);

      for (const res of [coursesRes, examsRes, questionsRes, attemptsRes, eventsRes, resultsRes, decisionsRes, appealsRes, enrollRes, evidenceRes, aiRes, profilesRes, userRolesRes]) {
        if (res.error) throw new Error(formatFriendlyError(res.error, "Could not load workspace data."));
      }
      const courses = coursesRes.data ?? [];
      const courseIds = new Set(courses.map((c) => c.id));
      const exams = (examsRes.data ?? []).filter((e) => isAdmin || courseIds.has(e.course_id));
      const examIds = new Set(exams.map((e) => e.id));
      const attempts = (attemptsRes.data ?? []).filter((a) => isAdmin || examIds.has(a.exam_id));
      const attemptIds = new Set(attempts.map((a) => a.id));

      return {
        courses,
        exams,
        questions: (questionsRes.data ?? []).filter((q) => isAdmin || courseIds.has(q.course_id)),
        attempts,
        events: (eventsRes.data ?? []).filter((ev) => isAdmin || attemptIds.has(ev.attempt_id)),
        results: (resultsRes.data ?? []).filter((r) => isAdmin || attemptIds.has(r.attempt_id)),
        decisions: (decisionsRes.data ?? []).filter((d) => isAdmin || attemptIds.has(d.attempt_id)),
        appeals: (appealsRes.data ?? []).filter((ap) => isAdmin || attemptIds.has(ap.attempt_id)),
        enrollments: (enrollRes.data ?? []).filter((en) => isAdmin || courseIds.has(en.course_id)),
        evidence: (evidenceRes.data ?? []).filter((ev) => isAdmin || attemptIds.has(ev.attempt_id)),
        aiPredictions: aiRes.data ?? [],
        profiles: profilesRes.data ?? [],
        userRoles: userRolesRes.data ?? [],
      };
    },
  });
}