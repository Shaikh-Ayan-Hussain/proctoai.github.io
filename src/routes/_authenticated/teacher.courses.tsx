import { createFileRoute } from "@tanstack/react-router";
import { StaffCourseManager } from "@/components/staff-course-manager";
export const Route = createFileRoute("/_authenticated/teacher/courses")({
  head: () => ({
    meta: [
      { title: "Courses & Enrollments — ProctoAI Teacher" },
      { name: "description", content: "Manage authorized courses and student enrollment rosters." },
      { property: "og:title", content: "Courses & Enrollments — ProctoAI Teacher" },
      { property: "og:description", content: "Course ownership and enrollment management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StaffCourseManager,
});
