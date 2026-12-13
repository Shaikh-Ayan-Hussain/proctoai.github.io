import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import {
  formatAuthEmailError,
  getPasswordRequirements,
  isAlreadyRegisteredSignup,
  isEmailNotConfirmedError,
  isValidEmail,
  normalizeEmail,
  parseAuthCallbackUrl,
  toVerificationOtpType,
} from "@/lib/auth-email-helpers";

describe("auth email callback and verification helpers", () => {
  it("parses recovery hash tokens and query codes", () => {
    const recovery = parseAuthCallbackUrl("", "#access_token=abc&type=recovery");
    expect(recovery.hasRecoveryHash).toBe(true);
    expect(recovery.hasAccessToken).toBe(true);
    expect(recovery.type).toBe("recovery");

    const pkce = parseAuthCallbackUrl("?code=pkce-123&type=signup", "");
    expect(pkce.code).toBe("pkce-123");
    expect(pkce.type).toBe("signup");

    const otp = parseAuthCallbackUrl("?token_hash=th-999&type=email_change", "");
    expect(otp.tokenHash).toBe("th-999");
    expect(toVerificationOtpType(otp.type)).toBe("email_change");
  });

  it("parses expired link errors from hash or query", () => {
    const expired = parseAuthCallbackUrl(
      "",
      "#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
    );
    expect(expired.error).toBe("access_denied");
    expect(expired.errorCode).toBe("otp_expired");
    expect(expired.errorDescription).toBe("Email link is invalid or has expired");
    expect(formatAuthEmailError(expired.errorDescription ?? "")).toContain("invalid or has expired");
  });

  it("formats rate-limit and cooldown errors clearly", () => {
    expect(formatAuthEmailError("over_email_send_rate_limit")).toContain("Spam or Junk");
    expect(
      formatAuthEmailError("For security purposes, you can only request this after 45 seconds."),
    ).toBe("For security, please wait 45 seconds before requesting another email.");
  });

  it("detects unconfirmed email errors and obfuscated duplicate signups", () => {
    expect(isEmailNotConfirmedError("Email not confirmed")).toBe(true);
    expect(isEmailNotConfirmedError("Invalid login credentials")).toBe(false);

    const duplicateUser = { id: "u1", identities: [] } as unknown as User;
    const freshUser = { id: "u2", identities: [{ id: "id-1" }] } as unknown as User;
    expect(isAlreadyRegisteredSignup(duplicateUser, false)).toBe(true);
    expect(isAlreadyRegisteredSignup(duplicateUser, true)).toBe(false);
    expect(isAlreadyRegisteredSignup(freshUser, false)).toBe(false);
  });

  it("validates normalized emails and password checklist requirements", () => {
    expect(normalizeEmail("  Student@University.EDU ")).toBe("student@university.edu");
    expect(isValidEmail("student@university.edu")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);

    expect(getPasswordRequirements("Pass1234", "Pass1234")).toEqual({
      minLength: true,
      hasLetter: true,
      hasNumber: true,
      matches: true,
    });
    expect(getPasswordRequirements("short", "other")).toEqual({
      minLength: false,
      hasLetter: true,
      hasNumber: false,
      matches: false,
    });
  });
});