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
    title: "Smart Exam Monitoring",
    desc: "With student permission, camera checks and browser tracking give teachers clear alerts to review.",
    span: "md:col-span-2",
  },
  {
    icon: Lock,
    title: "Safe Online Exams",
    desc: "Fullscreen exam mode, live countdown timer, mixed questions, and hidden answer keys.",
    span: "",
  },
  {
    icon: Radio,
    title: "Live Session Tracking",
    desc: "See active exam rooms, camera status, tab switches, and fullscreen exits in real time.",
    span: "",
  },
  {
    icon: ClipboardCheck,
    title: "Fast Auto-Grading",
    desc: "Automatic grading for multiple-choice and true/false questions, plus manual grading for short answers.",
    span: "",
  },
  {
    icon: Users,
    title: "Easy Student Setup",
    desc: "Simple sign-in for students, teachers, and admins with easy course enrollment.",
    span: "",
  },
  {
    icon: BarChart3,
    title: "Clear Exam Reports",
    desc: "View class averages, pass rates, and download student result sheets anytime.",
    span: "md:col-span-2",
  },
];

const PORTALS = [
  {
    title: "Student Portal",
    tab: "student" as const,
    icon: GraduationCap,
    points: [
      "See upcoming and open exams with clear start times",
      "Take exams in fullscreen with automatic answer saving",
      "View published grades and request a review if needed",
    ],
  },
  {
    title: "Teacher Portal",
    tab: "teacher" as const,
    icon: Eye,
    points: [
      "Create exams, add questions, and mix question order",
      "Watch live exam sessions and check any alerts or photos",
      "Grade answers, share results, and download reports",
    ],
  },
  {
    title: "Admin Portal",
    tab: "admin" as const,
    icon: ShieldCheck,
    points: [
      "Add students and teachers, and create courses",
      "View overall results across all courses and exams",
      "Adjust risk score settings and view activity logs",
    ],
  },
];

const NAV_LINKS = [
  { label: "Home", href: "#home" },
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "About", href: "#privacy" },
  { label: "Contact", href: "#footer" },
] as const;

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
            {NAV_LINKS.map((item) => (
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
            {NAV_LINKS.map((item) => (
              <a
                key={item.label}
                href={item.href}
                onClick={() => setMobileMenu(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-accent"
              >
                {item.label}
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
              SMART ONLINE EXAM PLATFORM
            </div>
            <h1 className="text-4xl leading-[1.1] font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl">
              <SplitText text="Simple Exams." />
              <br />
              <SplitText
                text="Fair Monitoring."
                wordClassName="procto-gradient-text"
                startDelay={0.18}
              />
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Run online exams with easy question setup, fullscreen test mode, helpful camera
              checks, and fast grading — all in one simple place.
            </p>
            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <Magnet>
                <Button
                  asChild
                  size="lg"
                  className="h-12 rounded-full px-7 text-sm font-semibold shadow-md"
                >
                  <Link to="/register-school">
                    Register Your School
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </Magnet>
              <Magnet>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="h-12 rounded-full bg-card px-6 text-sm font-semibold"
                >
                  <Link to="/register">Student Sign Up</Link>
                </Button>
              </Magnet>
              <Magnet>
                <Button
                  asChild
                  variant="ghost"
                  size="lg"
                  className="h-12 rounded-full px-5 text-sm font-semibold"
                >
                  <Link to="/demo" search={{ role: "student" }}>
                    <PlayCircle className="mr-2 h-4 w-4 text-primary" />
                    Try Demo
                  </Link>
                </Button>
              </Magnet>
            </div>
            <div className="grid gap-3 pt-4 sm:grid-cols-3">
              {[
                { icon: Eye, label: "Smart Camera Checks" },
                { icon: BarChart3, label: "Instant Exam Scores" },
                { icon: ShieldCheck, label: "Fullscreen Exam Lock" },
              ].map((t) => (
                <div
                  key={t.label}
                  className="flex items-center gap-2 rounded-xl border border-border bg-card/80 px-3 py-2.5 text-xs font-semibold text-foreground"
                >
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
            Easy for Students, Teachers, and Admins
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "Helpful Monitoring",
                desc: "Tracks fullscreen exits, tab switches, and head movement clearly",
              },
              {
                title: "All-in-One Setup",
                desc: "Courses, question banks, and timed online exams in one place",
              },
              {
                title: "Fast Results",
                desc: "Live exam timers, auto-saving answers, and quick grading",
              },
              {
                title: "Privacy First",
                desc: "Asks permission before camera use and deletes old photos in 30 days",
              },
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
              Everything You Need for Online Exams
            </h2>
            <p className="mt-3 text-base text-muted-foreground">
              Built to be easy for first-time students, teachers, and school admins.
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
              Three Easy Steps
            </h2>
          </div>
          <div className="relative mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Create Your Exam",
                desc: "Teachers pick a course, add questions, and choose the start and end time.",
              },
              {
                step: "02",
                title: "Students Take the Exam",
                desc: "Students sign in, turn on their camera, enter fullscreen mode, and answer questions.",
              },
              {
                step: "03",
                title: "Check & Share Results",
                desc: "Teachers review any alerts or snapshots, grade answers, and share results with students.",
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
              Separate Portals for Every User
            </h2>
            <p className="mt-3 text-base text-muted-foreground">
              Students, teachers, and admins each get their own simple workspace.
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
                    See Demo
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
              Fair Monitoring. Teachers Always Decide.
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              Alerts and risk scores only help teachers spot unusual activity. A student is never
              marked down without a teacher checking first.
            </p>
            <div className="space-y-3 pt-2">
              {[
                {
                  title: "Clear Camera Permission",
                  desc: "Students give permission before the camera turns on during an exam.",
                },
                {
                  title: "Photos Only When Needed",
                  desc: "Only quick snapshot photos are saved during alerts instead of full video recordings.",
                },
                {
                  title: "Teacher Review & Appeals",
                  desc: "Teachers check every alert, and students have 7 days to ask for a review.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <UserCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <div className="text-sm font-semibold text-foreground">{item.title}</div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="procto-card space-y-4 p-6">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold text-foreground">Data & Privacy Rules</div>
                <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">
                  Active
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-background p-4">
                  <div className="text-xs text-muted-foreground">Photo Cleanup</div>
                  <div className="mt-1 text-2xl font-bold text-foreground tnum">30 Days</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    After results are shared
                  </div>
                </div>
                <div className="rounded-xl bg-background p-4">
                  <div className="text-xs text-muted-foreground">Appeal Time</div>
                  <div className="mt-1 text-2xl font-bold text-primary tnum">7 Days</div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    To ask for a re-check
                  </div>
                </div>
              </div>
              <div className="rounded-xl border border-primary/20 bg-brand-soft p-3.5 text-xs text-brand-soft-foreground">
                Only the student's teacher and school admin can view exam photos, and every view is
                logged.
              </div>
            </div>
          </div>
        </FadeContent>
      </section>

      {/* Final CTA */}
      <section className="px-4 py-16 sm:px-6 lg:px-8">
        <div className="procto-navy-band mx-auto max-w-7xl rounded-3xl px-6 py-16 text-center shadow-xl sm:px-12">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Ready to Start Your Online Exams?
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-base text-navy-foreground/80">
            Create an account or try the interactive demo to see how easy ProctoAI is to use.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3.5">
            <Button asChild size="lg" className="h-12 rounded-full px-8">
              <Link to="/register-school">Register Your School</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-12 rounded-full border-navy-foreground/25 bg-navy-foreground/10 px-8 text-navy-foreground hover:bg-navy-foreground/20"
            >
              <Link to="/register">Join as Student</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="h-12 rounded-full border-navy-foreground/25 bg-navy-foreground/10 px-8 text-navy-foreground hover:bg-navy-foreground/20"
            >
              <Link to="/demo" search={{ role: "teacher" }}>
                Explore Demo
              </Link>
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
              Smart Online Exam Proctoring System for universities and institutions. Smarter Exams.
              Secure Assessments.
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase text-navy-foreground/60">
              Navigation
            </div>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li>
                <a href="#home" className="hover:text-primary">
                  Home
                </a>
              </li>
              <li>
                <a href="#features" className="hover:text-primary">
                  Features
                </a>
              </li>
              <li>
                <a href="#how-it-works" className="hover:text-primary">
                  How It Works
                </a>
              </li>
              <li>
                <a href="#privacy" className="hover:text-primary">
                  About
                </a>
              </li>
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase text-navy-foreground/60">
              Portals
            </div>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li>
                <Link to="/register-school" className="hover:text-primary">
                  Register School
                </Link>
              </li>
              <li>
                <Link to="/login" search={{ role: "student" }} className="hover:text-primary">
                  Student Portal
                </Link>
              </li>
              <li>
                <Link to="/login" search={{ role: "teacher" }} className="hover:text-primary">
                  Teacher Portal
                </Link>
              </li>
              <li>
                <Link to="/login" search={{ role: "admin" }} className="hover:text-primary">
                  Admin Portal
                </Link>
              </li>
              <li>
                <Link to="/demo" search={{ role: "student" }} className="hover:text-primary">
                  Interactive Demo
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider uppercase text-navy-foreground/60">
              Admin &amp; Security
            </div>
            <ul className="mt-3 space-y-2 text-sm text-navy-foreground/80">
              <li>
                <a href="#privacy" className="hover:text-primary">
                  Privacy Policy
                </a>
              </li>
              <li>
                <a href="#privacy" className="hover:text-primary">
                  Terms of Service
                </a>
              </li>
              <li>
                <span className="text-navy-foreground/60">exams@proctoai.edu</span>
              </li>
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
