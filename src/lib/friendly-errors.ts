export function hasSupabaseClientConfig(): boolean {
  if (
    typeof import.meta !== "undefined" &&
    (import.meta.env?.["VITEST"] || import.meta.env?.MODE === "test")
  ) {
    return true;
  }
  const url =
    (typeof import.meta !== "undefined" ? import.meta.env?.["VITE_SUPABASE_URL"] : undefined) ||
    (typeof process !== "undefined" ? process.env["SUPABASE_URL"] : undefined);
  const key =
    (typeof import.meta !== "undefined"
      ? import.meta.env?.["VITE_SUPABASE_PUBLISHABLE_KEY"]
      : undefined) ||
    (typeof process !== "undefined" ? process.env["SUPABASE_PUBLISHABLE_KEY"] : undefined);
  return Boolean(url && key);
}

function extractRawMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object") {
    const obj = err as { message?: unknown; error_description?: unknown; details?: unknown };
    if (typeof obj.message === "string" && obj.message.trim()) return obj.message;
    if (typeof obj.error_description === "string" && obj.error_description.trim()) {
      return obj.error_description;
    }
  }
  return "";
}

function extractErrorCode(err: unknown): string {
  if (err && typeof err === "object" && "code" in err) {
    const c = (err as { code?: unknown }).code;
    if (typeof c === "string") return c;
  }
  return "";
}

export function formatFriendlyError(
  err: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const raw = extractRawMessage(err).trim();
  const code = extractErrorCode(err);
  const lower = raw.toLowerCase();

  if (!raw && !code) return fallback;

  // Unique / duplicate record errors (PostgreSQL 23505)
  if (code === "23505" || lower.includes("duplicate key") || lower.includes("unique constraint")) {
    if (lower.includes("enrollments_course_id_student_id_key") || lower.includes("enrollments")) {
      return "This student is already enrolled in this course.";
    }
    if (lower.includes("courses_course_code_key") || lower.includes("course_code")) {
      return "A course with this course code already exists. Please use a different code.";
    }
    if (lower.includes("profiles_user_code") || lower.includes("user_code")) {
      return "This ID is already assigned to another user.";
    }
    if (lower.includes("email") || lower.includes("users_")) {
      return "An account with this email address already exists.";
    }
    if (lower.includes("appeals")) {
      return "You have already submitted an appeal for this exam.";
    }
    return "This record already exists. Please check your details and try again.";
  }

  // Foreign key / reference errors (PostgreSQL 23503)
  if (
    code === "23503" ||
    lower.includes("foreign key constraint") ||
    lower.includes("still referenced")
  ) {
    if (lower.includes("courses") || lower.includes("exams_course_id")) {
      return "Please delete the exams in this course before deleting the course.";
    }
    if (lower.includes("attempts") || lower.includes("exam")) {
      return "This exam already has student attempts and cannot be deleted.";
    }
    if (lower.includes("question")) {
      return "This question is used in an exam. Remove it from the exam first.";
    }
    return "This item is linked to other records and cannot be deleted.";
  }

  // Check / not-null validation errors
  if (code === "23502" || lower.includes("null value in column")) {
    return "Please fill in all required fields.";
  }
  if (code === "23514" || lower.includes("violates check constraint")) {
    return "One or more entered values are not valid. Please check and try again.";
  }

  // Permission & security errors
  if (
    code === "42501" ||
    lower.includes("forbidden") ||
    lower.includes("row-level security") ||
    lower.includes("permission denied")
  ) {
    return "You do not have permission to do this action.";
  }

  if (code === "PGRST116" || lower.includes("0 rows") || lower.includes("not found")) {
    return "The requested item could not be found.";
  }

  // Auth / login / signup errors
  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (lower.includes("email not confirmed") || lower.includes("email_not_confirmed")) {
    return "Your email is not verified yet. Please check your inbox and verify your email first.";
  }
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return "An account with this email address already exists.";
  }
  if (lower.includes("over_email_send_rate_limit") || lower.includes("rate limit")) {
    return "Too many requests right now. Please wait a few minutes and try again.";
  }
  if (lower.includes("password should be at least") || lower.includes("weak password")) {
    return "Please choose a stronger password (at least 8 characters with 1 letter and 1 number).";
  }
  if (lower.includes("new password should be different")) {
    return "Your new password must be different from your current password.";
  }
  if (lower.includes("invalid email") || lower.includes("unable to validate email")) {
    return "Please enter a valid email address.";
  }

  // Firebase Google Sign-In / Password Reset errors
  if (code === "auth/popup-closed-by-user" || lower.includes("auth/popup-closed-by-user")) {
    return "Google sign-in popup was closed before completing sign-in.";
  }
  if (code === "auth/cancelled-popup-request" || lower.includes("auth/cancelled-popup-request")) {
    return "A sign-in popup is already open. Please finish signing in there.";
  }
  if (code === "auth/popup-blocked" || lower.includes("auth/popup-blocked")) {
    return "Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.";
  }
  if (code === "auth/unauthorized-domain" || lower.includes("auth/unauthorized-domain")) {
    return "This domain is not yet added to Firebase Authorized Domains for Google Sign-In. Sign in with email and password, or add this domain in Firebase Authentication settings.";
  }
  if (code === "auth/network-request-failed" || lower.includes("auth/network-request-failed")) {
    return "Network error while contacting Google Sign-In. Please check your connection and try again.";
  }
  if (
    code === "auth/expired-action-code" ||
    code === "auth/invalid-action-code" ||
    lower.includes("auth/expired-action-code") ||
    lower.includes("auth/invalid-action-code")
  ) {
    return "This recovery link has expired or is no longer valid. Please request a new one.";
  }

  // Custom app RPC prefixed messages (e.g. "ALREADY_ATTEMPTED: ...")
  const rpcPrefixMatch = raw.match(/^[A-Z0-9_]+:\s*(.+)$/);
  if (rpcPrefixMatch?.[1]) {
    const clean = rpcPrefixMatch[1].trim();
    return clean.charAt(0).toUpperCase() + clean.slice(1) + (clean.endsWith(".") ? "" : ".");
  }

  // Network / timeout errors
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("fetch failed")
  ) {
    return "Could not connect to the server. Please check your internet connection and try again.";
  }

  // Missing backend / database configuration
  if (lower.includes("database is not configured") || lower.includes("sql_host")) {
    return "Database connection is not ready yet. Please check your Cloud SQL configuration.";
  }

  // Never leak raw Postgres SQL internals
  if (
    lower.includes("violates") ||
    lower.includes("constraint") ||
    lower.includes('relation "') ||
    lower.includes("syntax error") ||
    lower.includes("jwt")
  ) {
    return fallback;
  }

  return raw;
}

export function formatAuditAction(action: string): string {
  const labels: Record<string, string> = {
    "user.created": "User Created",
    "user.bulk_import": "Bulk Users Added",
    "user.access_updated": "Account Access Changed",
    "user.profile_updated": "Profile Updated",
    "user.deleted": "User Deleted",
    "exam.saved": "Exam Saved",
    "exam.published": "Exam Published",
    "exam.duplicated": "Exam Copied",
    "question.saved": "Question Saved",
    "result.published": "Result Published",
    "attempt.manual_graded": "Answers Graded",
    "review.decision": "Exam Review Done",
    "event.reviewed": "Alert Checked",
    "appeal.submitted": "Appeal Sent",
    "appeal.responded": "Appeal Answered",
    "retake.granted": "Retake Allowed",
    "settings.updated": "Settings Saved",
    "legal_hold.applied": "Evidence Saved (Hold)",
    "legal_hold.released": "Evidence Hold Removed",
    "evidence.viewed": "Photo Viewed",
    "evidence.purged": "Old Photos Deleted",
  };
  return labels[action] ?? action.replaceAll(".", " ").replaceAll("_", " ");
}

export function formatAuditTarget(targetType: string | null, targetId: string | null): string {
  const typeLabels: Record<string, string> = {
    user: "User",
    exam: "Exam",
    question: "Question",
    attempt: "Exam Attempt",
    proctoring_event: "Alert",
    appeal: "Appeal",
    setting: "Settings",
    evidence: "Photo Evidence",
  };
  const label = targetType ? (typeLabels[targetType] ?? targetType) : "System";
  return targetId ? `${label} (${targetId.slice(0, 8)})` : label;
}

function asRecord(details: unknown): Record<string, unknown> {
  if (details && typeof details === "object" && !Array.isArray(details)) {
    return details as Record<string, unknown>;
  }
  return {};
}

export function formatAuditDetails(
  action: string,
  details: unknown,
  targetId?: string | null,
): string {
  const d = asRecord(details);
  const str = (key: string) => (typeof d[key] === "string" ? String(d[key]).trim() : "");
  const num = (key: string) => (typeof d[key] === "number" ? d[key] : null);

  switch (action) {
    case "user.created": {
      const email = str("email");
      const role = str("role");
      if (email && role) return `Created a ${role} account for ${email}.`;
      if (email) return `Created account for ${email}.`;
      return "Created a new user account.";
    }
    case "user.bulk_import": {
      const total = num("total");
      const ok = num("succeeded");
      const failed = num("failed");
      if (total !== null && ok !== null) {
        return `Imported ${ok} of ${total} user accounts${failed ? ` (${failed} skipped)` : ""}.`;
      }
      return "Imported multiple user accounts from list.";
    }
    case "user.access_updated": {
      const role = str("role");
      const status = str("status");
      if (role && status) return `Updated role to ${role} and set status to ${status}.`;
      if (role) return `Updated account role to ${role}.`;
      if (status) return `Changed account status to ${status}.`;
      return "Updated user role or account status.";
    }
    case "user.profile_updated":
      return "Updated user profile details.";
    case "user.deleted": {
      const email = str("email");
      return email ? `Deleted user account (${email}).` : "Deleted a user account.";
    }
    case "exam.saved":
      return "Saved exam settings and questions.";
    case "exam.published":
      return "Published exam so enrolled students can see and take it.";
    case "exam.duplicated":
      return "Created a draft copy of an existing exam.";
    case "question.saved":
      return "Added or updated a question in the question bank.";
    case "result.published":
      return "Published exam score and grade to the student.";
    case "attempt.manual_graded":
      return "Teacher finished grading the student's written answers.";
    case "review.decision": {
      const decision = str("decision");
      if (decision === "cleared") return "Reviewer cleared this exam attempt.";
      if (decision === "flagged_confirmed") return "Reviewer confirmed an exam rule warning.";
      return "Recorded final review decision for exam attempt.";
    }
    case "event.reviewed": {
      const status = str("status");
      if (status === "dismissed") return "Dismissed this alert as normal activity.";
      if (status === "reviewed") return "Marked this alert as reviewed.";
      return "Updated proctoring alert status.";
    }
    case "appeal.submitted":
      return "Student sent an appeal for a flagged exam.";
    case "appeal.responded": {
      const status = str("status");
      if (status === "overturned") return "Accepted appeal and removed the flag.";
      if (status === "upheld") return "Rejected appeal and kept the flag.";
      return "Teacher responded to a student appeal.";
    }
    case "retake.granted": {
      const reason = str("reason");
      return reason ? `Allowed exam retake: ${reason}` : "Allowed a student to retake the exam.";
    }
    case "settings.updated": {
      const settingName = targetId ? targetId.replaceAll("_", " ") : "system setting";
      return `Updated ${settingName}.`;
    }
    case "legal_hold.applied":
      return "Saved exam photos on hold so they are not deleted.";
    case "legal_hold.released":
      return "Removed hold on exam photos.";
    case "evidence.viewed":
      return "Opened a student's exam photo for review.";
    case "evidence.purged": {
      const count = num("count");
      return count !== null
        ? `Deleted ${count} expired exam photo(s).`
        : "Cleaned up expired exam photos.";
    }
    default:
      return "Action completed successfully.";
  }
}
