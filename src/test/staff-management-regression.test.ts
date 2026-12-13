// @vitest-environment node
import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";

const url = process.env["SUPABASE_URL"];
const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
const live = Boolean(url && key && process.env["SUPABASE_SERVICE_ROLE_KEY"]);

describe.runIf(live)("Live staff authoring and authority regression", () => {
  const run = crypto.randomUUID().slice(0,8);
  const users: string[] = []; const exams: string[] = [];
  const clients: Partial<Record<"admin" | "teacher" | "student" | "outsider", SupabaseClient<Database>>> = {};
  let course = ""; let question = ""; let exam = ""; let attempt = ""; let studentId = ""; let teacherId = "";

  beforeAll(async () => {
    if (!url || !key) throw new Error("Live test configuration missing");
    for (const tag of ["admin", "teacher", "student", "outsider"] as const) {
      const role = tag === "outsider" ? "teacher" : tag;
      const password = `Regression9!${run}`;
      const email = `staff-${tag}-${run}@proctoai-test.invalid`;
      const created = await supabaseAdmin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `Staff regression ${tag}` } });
      if (created.error || !created.data.user) throw created.error ?? new Error("Provision failed");
      const id = created.data.user.id; users.push(id);
      if (tag === "student") studentId = id;
      if (tag === "teacher") teacherId = id;
      const assigned = await supabaseAdmin.from("user_roles").update({role}).eq("user_id",id);
      if (assigned.error) throw assigned.error;
      const client = createClient<Database>(url,key,{ auth: {persistSession:false,autoRefreshToken:false}, global:{fetch:(input,init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}` && key.startsWith("sb_")) headers.delete("Authorization");
        headers.set("apikey",key); return fetch(input,{...init,headers});
      }}});
      const signed = await client.auth.signInWithPassword({email,password});
      if (signed.error) throw signed.error;
      clients[tag] = client;
    }
    const teacher = clients.teacher;
    if (!teacher) throw new Error("Teacher missing");
    const created = await teacher.from("courses").insert({course_code:`STAFF-${run}`,course_name:"Staff Authoring Regression",teacher_id:teacherId}).select("id").single();
    if (created.error || !created.data) throw created.error ?? new Error("Course failed");
    course = created.data.id;
    const q = await teacher.rpc("save_staff_question", {_question:{course_id:course,question_type:"mcq",question_text:"Which option is correct?",topic:"Regression",difficulty:"easy",marks:5,options:[{option_text:"Correct",is_correct:true},{option_text:"Incorrect",is_correct:false}]}});
    if (q.error || !q.data) throw q.error ?? new Error("Question failed"); question=q.data;
    const e = await teacher.rpc("save_staff_exam", {_publish:true,_exam:{course_id:course,title:"Staff Regression Exam",start_time:new Date(Date.now()-60_000).toISOString(),end_time:new Date(Date.now()+3_600_000).toISOString(),duration_minutes:30,pass_percentage:50,shuffle_questions:true,shuffle_options:true,question_ids:[question]}});
    if (e.error || !e.data) throw e.error ?? new Error("Exam failed"); exam=e.data; exams.push(exam);
  },60_000);

  afterAll(async () => {
    if (attempt) await supabaseAdmin.from("attempts").delete().eq("id",attempt);
    if (exams.length) await supabaseAdmin.from("exams").delete().in("id",exams);
    if (course) { await supabaseAdmin.from("questions").delete().eq("course_id",course); await supabaseAdmin.from("courses").delete().eq("id",course); }
    for(const id of users) await supabaseAdmin.auth.admin.deleteUser(id);
  },60_000);

  it("publishes teacher-created exams with the exact mapped marks", async () => {
    const res = await clients.teacher?.from("exams").select("status,total_marks").eq("id",exam).single();
    expect(res?.error).toBeNull(); expect(res?.data).toEqual({status:"published",total_marks:5});
  });
  it("duplicates question mappings and total marks, not an empty exam", async () => {
    const copy = await clients.teacher?.rpc("duplicate_staff_exam",{_source:exam});
    expect(copy?.error).toBeNull(); if (!copy?.data) throw new Error("Copy missing"); exams.push(copy.data);
    const mapped = await clients.teacher?.from("exam_questions").select("question_id,marks,display_order").eq("exam_id",copy.data);
    expect(mapped?.data).toEqual([{question_id:question,marks:5,display_order:1}]);
    const row = await clients.teacher?.from("exams").select("status,total_marks").eq("id",copy.data).single();
    expect(row?.data).toEqual({status:"draft",total_marks:5});
  });
  it("rejects other teachers and students from authoring this teacher's exam", async () => {
    for (const tag of ["student","outsider"] as const) {
      const result = await clients[tag]?.rpc("duplicate_staff_exam",{_source:exam});
      expect(result?.error?.message).toContain("FORBIDDEN");
    }
  });
  it("requires exactly one correct MCQ option", async () => {
    const invalid = await clients.teacher?.rpc("save_staff_question",{_question:{course_id:course,question_type:"mcq",question_text:"Invalid key",difficulty:"easy",marks:2,options:[{option_text:"A",is_correct:true},{option_text:"B",is_correct:true}]}});
    expect(invalid?.error?.message).toContain("exactly one correct");
  });
  it("blocks students and teachers from assigning roles", async () => {
    for(const tag of ["student","teacher"] as const) {
      const result = await clients[tag]?.rpc("set_user_access",{_target:studentId,_role:"admin"});
      expect(result?.error?.message).toContain("FORBIDDEN");
    }
  });
  it("allows administrator role assignment but prevents administrator self-lockout", async () => {
    const admin = clients.admin; if (!admin) throw new Error("Admin missing");
    const assigned = await admin.rpc("set_user_access",{_target:studentId,_role:"student",_status:"active"}); expect(assigned.error).toBeNull();
    const me = await admin.auth.getUser(); if(!me.data.user) throw new Error("Admin session missing");
    const demote = await admin.rpc("set_user_access",{_target:me.data.user.id,_role:"student"});
    expect(demote.error?.message).toContain("own administrator access");
  });
  it("rejects non-student course enrollment", async () => {
    const result = await clients.admin?.from("enrollments").insert({course_id:course,student_id:teacherId});
    expect(result?.error?.message).toContain("Only student accounts");
  });
  it("locks question text and exam marks after the first attempt starts", async () => {
    const result = await supabaseAdmin.from("attempts").insert({exam_id:exam,student_id:studentId,status:"InProgress",started_at:new Date().toISOString(),deadline_at:new Date(Date.now()+1_800_000).toISOString(),final_cutoff_at:new Date(Date.now()+1_830_000).toISOString()}).select("id").single();
    if (result.error || !result.data) throw result.error ?? new Error("Attempt missing"); attempt=result.data.id;
    const q = await clients.teacher?.from("questions").update({question_text:"Changed after start"}).eq("id",question);
    expect(q?.error?.message).toContain("Question locked");
    const m = await clients.teacher?.from("exam_questions").update({marks:10}).eq("exam_id",exam).eq("question_id",question);
    expect(m?.error?.message).toContain("Exam locked");
  });
});