import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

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
  course: {
    id: string;
    course_code: string;
    course_name: string;
    department: string | null;
  } | null;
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

interface DashboardApiResponse {
  enrollments: Array<{
    course_id: string;
    courses: {
      id: string;
      course_code: string;
      course_name: string;
      department: string | null;
    } | null;
  }>;
  exams: Array<{
    id: string;
    course_id: string;
    title: string;
    description: string | null;
    instructions: string | null;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    total_marks: number;
    pass_percentage: number;
    status: string;
  }>;
  attempts: Array<{
    id: string;
    exam_id: string;
    attempt_no: number;
    status: string;
    started_at: string | null;
    deadline_at: string | null;
    submitted_at: string | null;
    is_flagged: boolean;
    risk_score: number;
    risk_level: string;
  }>;
  results: Array<{
    id: string;
    attempt_id: string;
    obtained_marks: number;
    total_marks: number;
    percentage: number;
    grade: string;
    passed: boolean;
    graded_at: string;
    published_at: string | null;
  }>;
  notifications: Array<{
    id: string;
    user_id: string;
    type: string;
    title: string;
    message: string;
    read_at: string | null;
    created_at: string;
  }>;
  retakeGrants: Array<{ id: string; exam_id: string; used_attempt_id: string | null }>;
  decisions: Array<{
    id: string;
    attempt_id: string;
    decision: string;
    notes: string | null;
    decided_at: string;
  }>;
  appeals: Array<{
    id: string;
    decision_id: string;
    attempt_id: string;
    reason: string;
    status: string;
    response_notes: string | null;
    created_at: string;
    responded_at: string | null;
  }>;
}

export function studentDashboardQuery(userId: string) {
  return queryOptions({
    queryKey: ["student", "dashboard", userId],
    queryFn: async () => {
      const data = await apiClient.get<DashboardApiResponse>("/api/student/dashboard");

      const courseMap = new Map<
        string,
        { id: string; course_code: string; course_name: string; department: string | null }
      >();
      for (const e of data.enrollments ?? []) {
        if (e.courses) courseMap.set(e.courses.id, e.courses);
      }

      const attempts = data.attempts ?? [];
      const grants = data.retakeGrants ?? [];
      const now = Date.now();

      const exams: StudentExamItem[] = (data.exams ?? [])
        .filter((ex) => courseMap.has(ex.course_id))
        .map((ex) => {
          const exAttempts = attempts.filter((a) => a.exam_id === ex.id);
          const latest = exAttempts[0] ?? null;
          const hasRetakeGrant = grants.some((g) => g.exam_id === ex.id && !g.used_attempt_id);
          const startMs = new Date(ex.start_time).getTime();
          const endMs = new Date(ex.end_time).getTime();

          let windowState: StudentExamItem["windowState"] = "upcoming";
          if (
            latest &&
            (latest.status === "InProgress" ||
              (latest.status === "Flagged" && !latest.submitted_at))
          ) {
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

      const resultMap = new Map((data.results ?? []).map((r) => [r.attempt_id, r]));
      const decisionMap = new Map((data.decisions ?? []).map((d) => [d.attempt_id, d]));
      const appealMap = new Map((data.appeals ?? []).map((ap) => [ap.attempt_id, ap]));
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
        notifications: data.notifications ?? [],
      };
    },
  });
}
