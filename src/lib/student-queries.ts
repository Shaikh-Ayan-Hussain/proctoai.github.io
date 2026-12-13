import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface StudentExamItem {
  id: string;
  title: string;
  description: string | null;
  instructions: string | null;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  total_marks: number;
  pass_percentage: number;
  status: string;
  course: { id: string; course_code: string; course_name: string; department: string | null } | null;
  latestAttempt: {
    id: string;
    attempt_no: number;
    status: string;
    submitted_at: string | null;
    deadline_at: string | null;
    is_flagged: boolean;
  } | null;
  hasRetakeGrant: boolean;
  windowState: "available" | "upcoming" | "closed" | "in_progress" | "completed";
}

export function studentDashboardQuery(userId: string) {
  return queryOptions({
    queryKey: ["student", "dashboard", userId],
    queryFn: async () => {
      await supabase.rpc("sweep_overdue_attempts");
      const [enrollRes, examsRes, attemptsRes, resultsRes, notifRes, grantsRes, decisionsRes, appealsRes] =
        await Promise.all([
          supabase.from("enrollments").select("course_id, courses(id, course_code, course_name, department)").eq("student_id", userId),
          supabase.from("exams").select("id, course_id, title, description, instructions, start_time, end_time, duration_minutes, total_marks, pass_percentage, status").neq("status", "draft").order("start_time", { ascending: true }),
          supabase.from("attempts").select("id, exam_id, attempt_no, status, started_at, deadline_at, submitted_at, is_flagged, risk_score, risk_level").eq("student_id", userId).order("created_at", { ascending: false }),
          supabase.from("results").select("id, attempt_id, obtained_marks, total_marks, percentage, grade, passed, graded_at, published_at"),
          supabase.from("notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(50),
          supabase.from("retake_grants").select("id, exam_id, used_attempt_id").eq("student_id", userId),
          supabase.from("review_decisions").select("id, attempt_id, decision, notes, decided_at"),
          supabase.from("appeals").select("id, decision_id, attempt_id, reason, status, response_notes, created_at, responded_at").eq("student_id", userId),
        ]);

      const courseMap = new Map<string, { id: string; course_code: string; course_name: string; department: string | null }>();
      for (const e of enrollRes.data ?? []) {
        const c = e.courses as unknown as { id: string; course_code: string; course_name: string; department: string | null } | null;
        if (c) courseMap.set(c.id, c);
      }

      const attempts = attemptsRes.data ?? [];
      const grants = grantsRes.data ?? [];
      const now = Date.now();

      const exams: StudentExamItem[] = (examsRes.data ?? [])
        .filter((ex) => courseMap.has(ex.course_id))
        .map((ex) => {
          const exAttempts = attempts.filter((a) => a.exam_id === ex.id);
          const latest = exAttempts[0] ?? null;
          const hasRetakeGrant = grants.some((g) => g.exam_id === ex.id && !g.used_attempt_id);
          const startMs = new Date(ex.start_time).getTime();
          const endMs = new Date(ex.end_time).getTime();

          let windowState: StudentExamItem["windowState"] = "upcoming";
          if (latest && (latest.status === "InProgress" || (latest.status === "Flagged" && !latest.submitted_at))) {
            windowState = "in_progress";
          } else if (latest && !hasRetakeGrant) {
            windowState = "completed";
          } else if (ex.status === "closed" || now > endMs) {
            windowState = "closed";
          } else if (now >= startMs && now <= endMs) {
            windowState = "available";
          } else {
            windowState = "upcoming";
          }

          return {
            id: ex.id,
            title: ex.title,
            description: ex.description,
            instructions: ex.instructions,
            start_time: ex.start_time,
            end_time: ex.end_time,
            duration_minutes: ex.duration_minutes,
            total_marks: Number(ex.total_marks),
            pass_percentage: Number(ex.pass_percentage),
            status: ex.status,
            course: courseMap.get(ex.course_id) ?? null,
            latestAttempt: latest,
            hasRetakeGrant,
            windowState,
          };
        });

      const resultMap = new Map((resultsRes.data ?? []).map((r) => [r.attempt_id, r]));
      const decisionMap = new Map((decisionsRes.data ?? []).map((d) => [d.attempt_id, d]));
      const appealMap = new Map((appealsRes.data ?? []).map((ap) => [ap.attempt_id, ap]));
      const examMap = new Map(exams.map((ex) => [ex.id, ex]));

      const history = attempts.map((a) => ({
        ...a,
        exam: examMap.get(a.exam_id) ?? null,
        result: resultMap.get(a.id) ?? null,
        decision: decisionMap.get(a.id) ?? null,
        appeal: appealMap.get(a.id) ?? null,
      }));

      const publishedResults = history.filter((h) => h.result && h.result.published_at);
      const avgScore =
        publishedResults.length > 0
          ? Math.round(
              publishedResults.reduce((acc, r) => acc + Number(r.result?.percentage ?? 0), 0) /
                publishedResults.length,
            )
          : 0;

      return {
        courses: Array.from(courseMap.values()),
        exams,
        history,
        publishedResults,
        avgScore,
        notifications: notifRes.data ?? [],
      };
    },
  });
}