export type EmailOtpType = "signup" | "email" | "email_change" | "recovery";

export interface UserLike {
  id: string;
  identities?: Array<{ id?: string }> | null;
}

export interface ParsedAuthCallback {
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
  hasAccessToken: boolean;
  hasRecoveryHash: boolean;
  hasVerificationHash: boolean;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string): boolean {
  const normalized = normalizeEmail(value);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function parseAuthCallbackUrl(search: string, hash: string): ParsedAuthCallback {
  const queryParams = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const hashParams = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);

  const type = queryParams.get("type") ?? hashParams.get("type");
  const error = queryParams.get("error") ?? hashParams.get("error");
  const errorCode = queryParams.get("error_code") ?? hashParams.get("error_code");
  const rawDescription =
    queryParams.get("error_description") ?? hashParams.get("error_description");
  const errorDescription = rawDescription ? rawDescription.replace(/\+/g, " ") : null;
  const hasAccessToken = hashParams.has("access_token");

  return {
    code: queryParams.get("code"),
    tokenHash: queryParams.get("token_hash") ?? hashParams.get("token_hash"),
    type,
    error,
    errorCode,
    errorDescription,
    hasAccessToken,
    hasRecoveryHash: hashParams.get("type") === "recovery",
    hasVerificationHash:
      hashParams.get("type") === "signup" ||
      hashParams.get("type") === "email" ||
      hashParams.get("type") === "email_change",
  };
}

export function toVerificationOtpType(rawType: string | null): EmailOtpType {
  if (rawType === "email_change") return "email_change";
  if (rawType === "email") return "email";
  return "signup";
}

export function isEmailNotConfirmedError(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes("email not confirmed") || lower.includes("email_not_confirmed");
}

export function isAlreadyRegisteredSignup(
  user: UserLike | null | undefined,
  hasSession: boolean,
): boolean {
  return Boolean(
    user && !hasSession && Array.isArray(user.identities) && user.identities.length === 0,
  );
}

export function formatAuthEmailError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("over_email_send_rate_limit") || lower.includes("rate limit")) {
    return "Too many email requests in a short time. Please wait a few minutes and check your Spam or Junk folder before trying again.";
  }
  const waitMatch = lower.match(/after\s+(\d+)\s+seconds?/);
  const waitSeconds = waitMatch?.[1];
  if (waitSeconds) {
    return `For security, please wait ${waitSeconds} seconds before requesting another email.`;
  }
  if (lower.includes("otp_expired") || lower.includes("expired") || lower.includes("invalid")) {
    return "This email link is invalid or has expired. Please request a fresh link below.";
  }
  return message;
}

export function getPasswordRequirements(password: string, confirmPassword: string) {
  return {
    minLength: password.length >= 8,
    hasLetter: /[A-Za-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    matches: confirmPassword.length > 0 && password === confirmPassword,
  };
}
