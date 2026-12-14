import { describe, expect, it } from "vitest";
import { summarizeScores, escapeReportText } from "@/lib/staff-reports";
describe("Staff result report calculations", () => {
  it("uses both middle scores for even cohorts", () => {
    expect(summarizeScores([10, 30, 70, 90])).toEqual({
      mean: 50,
      median: 50,
      highest: 90,
      lowest: 10,
    });
  });
  it("uses the middle score for odd cohorts", () => {
    expect(summarizeScores([90, 30, 50]).median).toBe(50);
  });
  it("does not execute student-supplied report content", () => {
    expect(escapeReportText('<script>alert("x")</script>')).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    );
  });
});
