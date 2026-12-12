import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  GraduationCap,
  Lock,
  Menu,
  PlayCircle,
  Radio,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { ProctoLogo } from "@/components/proctoai-brand";
import {
  AuroraBackground,
  FadeContent,
  Magnet,
  SplitText,
  SpotlightCard,
  SubtleParticles,
} from "@/components/react-bits";
import { LandingDashboardPreview } from "@/components/landing-dashboard-preview";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "ProctoAI — Smarter Exams. Secure Assessments." },
      {
        name: "description",
        content:
          "University online examination management and AI-assisted proctoring with browser lockdown, consented webcam checks, and human-in-the-loop review.",
      },
      { property: "og:title", content: "ProctoAI — Smarter Exams. Secure Assessments." },
      {
        property: "og:description",
        content:
          "Transform online examinations with intelligent monitoring, secure assessments, real-time insights, and simplified management.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const FEATURES = [
  {
    icon: Eye,
    title: "AI-Assisted Proctoring",
    desc: "Consented periodic frame checks and behavioral risk scoring assist educators with clear, timestamped review indicators.",
    span: "md:col-span-2",
  },
  {
    icon: Lock,
    title: "Secure Online Exams",
    desc: "Forced fullscreen mode, server-synced countdown timer, randomized questions, and server-side-only answer keys.",
    span: "",
  },
  {
    icon: Radio,
    title: "Real-Time Monitoring",
    desc: "Live session telemetry showing camera health, connection stability, tab switches, and prioritized incident dockets.",
    span: "",
  },
  {
    icon: ClipboardCheck,
    title: "Automated Result Management",
    desc: "Instant MCQ and True/False grading, optional short-answer scoring, configurable grade scales, and dual-path publishing.",
    span: "",
  },
  {
    icon: Users,
    title: "Student Management",
    desc: "Role-based onboarding, bulk CSV roster import, course enrollment governance, and controlled retake grants.",
    span: "",
  },
  {
    icon: BarChart3,
    title: "Exam Analytics",
    desc: "Cohort score distributions, pass rates, department integrity benchmarks, and CSV/HTML forensic audit exports.",
    span: "md:col-span-2",
  },
];

const PORTALS = [
  {
    title: "Student Portal",
    tab: "student" as const,
    icon: GraduationCap,
    points: [
      "View available and upcoming exams with live schedule status",
      "Distraction-free exam room with auto-save & offline grace sync",
      "Published scores, letter grades, and 7-day appeal workflow",
    ],
  },
  {
    title: "Teacher Portal",
    tab: "teacher" as const,
    icon: Eye,
    points: [
      "Create exams, manage question banks, and randomize papers",
      "Monitor live sessions, inspect timelines, and review alerts",
      "Record review decisions, publish results, and export reports",
    ],
  },
  {
    title: "Admin Portal",
    tab: "admin" as const,
    icon: ShieldCheck,
    points: [
      "Manage students, faculty, courses, and bulk CSV enrollments",
      "Configure risk weights, thresholds, camera policy, and grade scale",
      "Audit trails, 30-day evidence retention, legal holds, and analytics",
    ],
  },
];

function Index() {
  const [mobileMenu, setMobileMenu] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Floating Sticky Pill Navbar */}
      <header className="sticky top-0 z-50 px-4 pt-4">
        <div className="procto-glass mx-auto flex h-16 max-w-7xl items-center justify-between rounded-full px-5 shadow-sm">
          <Link to="/">
            <ProctoLogo size="sm" />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
            {[
              { label: "Home", href: "#home" },
              { label: "Features", href: "#features" },
              { label: "How It Works", href: "#how-it-works" },
              { label: "About", href: "#privacy" },
              { label: "Contact", href: "#footer" },
            ].map((item) => (
              <a
                key={item.label}
                href={item.href}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-brand-soft hover:text-primary"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="hidden items-center gap-2.5 md:flex">
            <Button variant="ghost" asChild className="rounded-full">
              <Link to="/login">Login</Link>
            </Button>
            <Button asChild className="rounded-full px-5">
              <Link to="/register">Get Started</Link>
            </Button>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileMenu((v) => !v)}
            aria-label="Toggle menu"
          >
            {mobileMenu ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
        {mobileMenu && (
          <div className="procto-card mx-auto mt-2 max-w-7xl space-y-2 p-4 md:hidden">
            {["Home", "Features", "How It Works", "About", "Contact"].map((item) => (
              <a
                key={item}
                href={`#${item.toLowerCase().replaceAll(" ", "-")}`}
                onClick={() => setMobileMenu(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
              >
                {item}
              </a>
            ))}
            <div className="flex gap-2 pt-2">
              <Button variant="outline" asChild className="flex-1">
                <Link to="/login">Login</Link>
              </Button>
              <Button asChild className="flex-1">
                <Link to="/register">Get Started</Link>
              </Button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section id="home" className="relative overflow-hidden pt-12 pb-20 lg:pt-18 lg:pb-28">
        <AuroraBackground />
        <SubtleParticles />
        <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-brand-soft px-3.5 py-1.5 text-xs font-semibold tracking-wider text-brand-soft-foreground uppercase">
              <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
              AI-POWERED EXAMINATION PLATFORM
            </div>
            <h1 className="text-4xl leading-[1.1] font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              <SplitText text="Smarter Exams." />
              <br />
              <SplitText text="Secure Assessments." wordClassName="procto-gradient-text" startDelay={0.18} />
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Transform online examinations with intelligent monitoring, secure assessments, real-time insights, and
              simplified examination management — all in one platform.
            </p>
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Magnet>
                <Button asChild size="lg" className="h-12 rounded-full px-7 text-sm font-semibold shadow-md">
                  <Link to="/register">
                    Get Started
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </Magnet>
              <Magnet>
                <Button asChild variant="outline" size="lg" className="h-12 rounded-full bg-card px-6 text-sm font-semibold">
                  <Link to="/demo" search={{ role: "student" }}>
                    <PlayCircle className="mr-2 h-4 w-4 text-primary" />
                    Explore Demo
                  </Link>
                </Button>
              </Magnet>
            </div>
            <div className="grid gap-3 pt-4 sm:grid-cols-3">
              {[
                { icon: Eye, label: "AI-Assisted Monitoring" },
                { icon: BarChart3, label: "Real-Time Exam Insights" },
                { icon: ShieldCheck, label: "Secure Examination Experience" },
              ].map((t) => (
                <div key={t.label} className="flex items-center gap-2 rounded-xl border border-border bg-card/80 px-3 py-2.5 text-xs font-semibold text-foreground">
                  <t.icon className="h-4 w-4 shrink-0 text-primary" />
                  <span>{t.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-6">
            <LandingDashboardPreview />
          </div>
        </div>
      </section>

      {/* Trust Band */}
      <section className="border-y border-border bg-card py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-center text-xs font-semibold tracking-widest text-muted-foreground uppercase">
            Built for Modern Digital Education
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { title: "Intelligent Monitoring", desc: "Behavioral & webcam indicators built for academic integrity" },
              { title: "Centralized Exam Management", desc: "Courses, reusable question banks, and timed delivery in one hub" },
              { title: "Real-Time Insights", desc: "Server-synced timers, live telemetry, and instant auto-grading" },
              { title: "Privacy-Conscious Design", desc: "Explicit consent, encrypted evidence, and 30-day auto-purge" },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-border bg-background p-4">
                <div className="text-sm font-semibold text-foreground">{item.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Magic Bento Features */}
      <section id="features" className="py-20">
        <FadeContent className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Everything You Need for Smarter Examinations
            </h2>
            <p className="mt-3 text-base text-muted-foreground">
              Designed around university examination workflows, strict role-based security, and resilient exam delivery.
            </p>
          </div>
          <div className="mt-12 grid gap-5 md:grid-cols-4">
            {FEATURES.map((f) => (
              <SpotlightCard key={f.title} className={`p-6 ${f.span}`}>
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-primary">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-lg font-semibold text-foreground">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
              </SpotlightCard>
            ))}
          </div>
        </FadeContent>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-y border-border bg-card py-20">
        <FadeContent className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Three Simple Steps to Smarter Exams
            </h2>
          </div>
          <div className="relative mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Create Your Exam",
                desc: "Teachers create exams, add MCQs, True/False or short-answer items, and schedule examination windows.",
              },
              {
                step: "02",
                title: "Students Take Exams",
                desc: "Students log in, accept privacy consent, complete camera verification, attempt exams, and submit answers online.",
              },
              {
                step: "03",
                title: "Monitor and Review",
                desc: "Teachers review live exam activity, timestamped proctoring alerts, human review decisions, and published results.",
              },
            ].map((s) => (
              <div key={s.step} className="procto-card relative p-6">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground tnum">
                  {s.step}
                </span>
                <h3 className="mt-4 text-lg font-semibold text-foreground">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
              </div>
            ))}
          </div>
        </FadeContent>
      </section>

      {/* Three Role Portals */}
      <section className="py-20">
        <FadeContent className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              One Platform. Three Powerful Experiences.
            </h2>
            <p className="mt-3 text-base text-muted-foreground">
              Dedicated workspaces for students, educators, and institutional administrators with strict RBAC isolation.
            </p>
          </div>
          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {PORTALS.map((p) => (
              <SpotlightCard key={p.title} className="flex flex-col justify-between p-6">
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-soft text-primary">
                    <p.icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-xl font-bold text-foreground">{p.title}</h3>
                  <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
                    {p.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-6 border-t border-border pt-4">
                  <Link
                    to="/demo"
                    search={{ role: p.tab }}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
                  >
                    Explore More
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </SpotlightCard>
            ))}
          </div>
        </FadeContent>
      </section>

      {/* Ethical Privacy Section */}
      <section id="privacy" className="border-y border-border bg-card py-20">
        <FadeContent className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <div className="space-y-4 lg:col-span-7">
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Smart Monitoring. Responsible Assessment.
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Proctoring alerts and risk scores are assistive indicators for human review — never automatic proof of
              cheating or academic misconduct. No student is penalized without an explicit educator decision.
            </p>
            <div className="space-y-3 pt-2">
              {[
                { title: "Transparent Camera Permissions", desc: "Webcam capture starts only after explicit consent and can be withdrawn mid-exam under documented policy." },
                { title: "Privacy-Conscious Monitoring", desc: "Periodic compressed snapshots only (no continuous recording), isolated behind authorized review and audit logs." },
                { title: "Human Review of Proctoring Alerts", desc: "Flagged attempts follow a mandatory teacher review gate with a 7-day student appeal process." },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-3 rounded-xl border border-border bg-background p-4">
                  <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="text-sm font-semibold text-foreground">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="procto-card space-y-4 p-6">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">Data Governance & Retention</div>
                <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">Policy Enforced</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-background p-4">
                  <div className="text-xs text-muted-foreground">Auto-Purge Window</div>
                  <div className="mt-1 text-2xl font-bold text-foreground tnum">30 Days</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">Post result publication</div>
                </div>
                <div className="rounded-xl bg-background p-4">
                  <div className="text-xs text-muted-foreground">Appeal Window</div>
                  <div className="mt-1 text-2xl font-bold text-primary tnum">7 Days</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">For confirmed flags</div>
                </div>
              </div>
              <div className="rounded-xl border border-primary/20 bg-brand-soft p-3.5 text-xs text-brand-soft-foreground">
                Every evidence view is access-controlled to the course teacher and institutional admin and recorded in
                the immutable audit log.
              </div>
            </div>
          </div>
        </FadeContent>
      </section>

      {/* Final CTA */}
      <section className="px-4 py-16 sm:px-6 lg:px-8">
        <div className="procto-navy-band mx-auto max-w-7xl rounded-3xl px-6 py-16 text-center shadow-xl sm:px-12">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Ready to Transform Your Examination Experience?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-base text-navy-foreground/80">
            Bring smarter examination management and AI-assisted monitoring into one platform.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3.5">
            <Button asChild size="lg" className="h-12 rounded-full px-8">
              <Link to="/register">Get Started</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-12 rounded-full border-navy-foreground/25 bg-navy-foreground/10 px-8 text-navy-foreground hover:bg-navy-foreground/20"
            >
              <Link to="/demo" search={{ role: "teacher" }}>Explore Demo</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="footer" className="bg-navy text-navy-foreground">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <ProctoLogo inverted size="sm" />
            <p className="text-xs leading-relaxed text-navy-foreground/75">
              Smart Online Exam Proctoring System for universities and institutions. Smarter Exams. Secure Assessments.
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase text-navy-foreground/60">Navigation</div>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li><a href="#home" className="hover:text-primary">Home</a></li>
              <li><a href="#features" className="hover:text-primary">Features</a></li>
              <li><a href="#how-it-works" className="hover:text-primary">How It Works</a></li>
              <li><a href="#privacy" className="hover:text-primary">About</a></li>
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase text-navy-foreground/60">Portals</div>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li><Link to="/login" search={{ role: "student" }} className="hover:text-primary">Student Portal</Link></li>
              <li><Link to="/login" search={{ role: "teacher" }} className="hover:text-primary">Teacher Portal</Link></li>
              <li><Link to="/login" search={{ role: "admin" }} className="hover:text-primary">Admin Portal</Link></li>
              <li><Link to="/demo" search={{ role: "student" }} className="hover:text-primary">Interactive Demo</Link></li>
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase text-navy-foreground/60">Governance</div>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li><a href="#privacy" className="hover:text-primary">Privacy Policy</a></li>
              <li><a href="#privacy" className="hover:text-primary">Terms of Service</a></li>
              <li><span className="text-navy-foreground/60">exams@proctoai.edu</span></li>
            </ul>
          </div>
        </div>
        <div className="border-t border-navy-foreground/10 py-5 text-center text-xs text-navy-foreground/60">
          © 2026 ProctoAI. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
