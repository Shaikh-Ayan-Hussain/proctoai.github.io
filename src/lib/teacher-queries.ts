import { queryOptions } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface StaffWorkspaceData {
  courses: Array<{
    id: string;
    course_code: string;
    course_name: string;
    department: string | null;
    teacher_id: string;
    created_at: string;
    teacher: { id: string; full_name: string; user_code: string | null; email: string } | null;
  }>;
  exams: Array<{
    id: string;
    course_id: string;
    created_by: string;
    title: string;
    description: string | null;
    instructions: string | null;
    start_time: string;
    end_time: string;
    duration_minutes: number;
    total_marks: number;
    pass_percentage: number;
    shuffle_questions: boolean;
    shuffle_options: boolean;
    status: string;
    created_at: string;
  }>;
  questions: Array<{
    id: string;
    course_id: string;
    question_type: string;
    question_text: string;
    topic: string | null;
    difficulty: string;
    marks: number;
    created_by: string | null;
    created_at: string;
    question_options: Array<{
      id: string;
      question_id: string;
      option_text: string;
      is_correct: boolean;
      sort_order: number;
    }>;
  }>;
  attempts: Array<{
    id: string;
    exam_id: string;
    student_id: string;
    attempt_no: number;
    status: string;
    is_flagged: boolean;
    started_at: string | null;
    deadline_at: string | null;
    submitted_at: string | null;
    submit_reason: string | null;
    risk_score: number;
    risk_level: string;
    ai_fallback: boolean;
    legal_hold: boolean;
    created_at: string;
    student: {
      id: string;
      full_name: string;
      email: string;
      user_code: string | null;
      department: string | null;
      semester: string | null;
    } | null;
  }>;
  events: Array<{
    id: string;
    attempt_id: string;
    event_type: string;
    source: string;
    severity: string;
    metadata: Record<string, unknown>;
    event_time: string;
    review_status: string;
    reviewer_notes: string | null;
    reviewed_by: string | null;
    reviewed_at: string | null;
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
    published_by: string | null;
  }>;
  decisions: Array<{
    id: string;
    attempt_id: string;
    reviewer_id: string;
    decision: string;
    notes: string | null;
    decided_at: string;
  }>;
  appeals: Array<{
    id: string;
    decision_id: string;
    attempt_id: string;
    student_id: string;
    reason: string;
    status: string;
    response_notes: string | null;
    responded_by: string | null;
    created_at: string;
    responded_at: string | null;
  }>;
  enrollments: Array<{
    id: string;
    course_id: string;
    student_id: string;
    enrolled_at: string;
    student: {
      id: string;
      full_name: string;
      email: string;
      user_code: string | null;
      department: string | null;
      semester: string | null;
    } | null;
  }>;
  evidence: Array<{
    id: string;
    event_id: string;
    attempt_id: string;
    storage_path: string;
    mime_type: string;
    captured_at: string;
    retention_until: string | null;
    legal_hold: boolean;
  }>;
  aiPredictions: Array<{
    id: string;
    event_id: string;
    model_type: string;
    prediction_label: string;
    confidence: number;
    risk_score: number;
    model_version: string;
    created_at: string;
  }>;
  profiles: Array<{
    id: string;
    full_name: string;
    email: string;
    user_code: string | null;
    department: string | null;
    semester: string | null;
    status: string;
    created_at: string;
  }>;
  userRoles: Array<{ user_id: string; role: "student" | "teacher" | "admin" }>;
}

export function staffWorkspaceQuery(userId: string, isAdmin: boolean) {
  return queryOptions({
    queryKey: ["staff", "workspace", userId, isAdmin],
    queryFn: async () => apiClient.get<StaffWorkspaceData>("/api/staff/workspace"),
  });
}
