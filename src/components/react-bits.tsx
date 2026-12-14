import { useEffect, useRef, useState, type ReactNode, type MouseEvent } from "react";
import { cn } from "@/lib/utils";

/** React Bits-inspired Split Text staggered word entrance */
export function SplitText({
  text,
  className,
  wordClassName,
  delayStep = 0.06,
  startDelay = 0,
}: {
  text: string;
  className?: string;
  wordClassName?: string;
  delayStep?: number;
  startDelay?: number;
}) {
  const words = text.split(" ");
  return (
    <span className={cn("inline-flex flex-wrap gap-x-[0.28em]", className)}>
      {words.map((word, idx) => (
        <span
          key={`${word}-${idx}`}
          className={cn("inline-block animate-procto-word", wordClassName)}
          style={{ animationDelay: `${startDelay + idx * delayStep}s` }}
        >
          {word}
        </span>
      ))}
    </span>
  );
}

/** React Bits-inspired animated blue-cyan Gradient Text */
export function GradientText({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("procto-gradient-text", className)}>{children}</span>;
}

/** React Bits-inspired low-opacity Aurora ambient background */
export function AuroraBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="animate-procto-aurora absolute -top-28 -left-24 h-96 w-96 rounded-full bg-primary/14 blur-3xl" />
      <div
        className="animate-procto-aurora absolute top-20 right-[-8%] h-[28rem] w-[28rem] rounded-full bg-chart-2/16 blur-3xl"
        style={{ animationDelay: "-4s" }}
      />
      <div
        className="animate-procto-aurora absolute bottom-[-10%] left-1/3 h-80 w-80 rounded-full bg-primary/10 blur-3xl"
        style={{ animationDelay: "-7s" }}
      />
    </div>
  );
}

/** React Bits-inspired subtle low-density ambient particles */
export function SubtleParticles() {
  const dots = [
    { x: "8%", y: "18%", s: 4, d: "0s" },
    { x: "22%", y: "72%", s: 3, d: "1.2s" },
    { x: "38%", y: "26%", s: 3, d: "2.4s" },
    { x: "55%", y: "82%", s: 4, d: "0.7s" },
    { x: "71%", y: "16%", s: 3, d: "1.8s" },
    { x: "86%", y: "64%", s: 4, d: "2.9s" },
    { x: "92%", y: "28%", s: 3, d: "0.4s" },
    { x: "14%", y: "48%", s: 3, d: "3.1s" },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {dots.map((dot, i) => (
        <span
          key={i}
          className="animate-procto-float absolute rounded-full bg-primary/25"
          style={{ left: dot.x, top: dot.y, width: dot.s, height: dot.s, animationDelay: dot.d }}
        />
      ))}
    </div>
  );
}

/** React Bits-inspired cursor-following Spotlight Card */
export function SpotlightCard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  function onMove(e: MouseEvent<HTMLDivElement>) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top, active: true });
  }

  return (
    <div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={() => setPos((p) => ({ ...p, active: false }))}
      className={cn(
        "procto-card relative overflow-hidden transition-all duration-200 hover:border-primary/35 hover:shadow-md",
        className,
      )}
    >
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: pos.active ? 1 : 0,
          background: `radial-gradient(360px circle at ${pos.x}px ${pos.y}px, oklch(0.546 0.232 262.88 / 0.08), transparent 72%)`,
        }}
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

/** React Bits-inspired subtle Magnet hover wrapper for primary CTAs */
export function Magnet({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  function handleMove(e: MouseEvent<HTMLDivElement>) {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const dx = (e.clientX - (rect.left + rect.width / 2)) * 0.14;
    const dy = (e.clientY - (rect.top + rect.height / 2)) * 0.14;
    setOffset({ x: Math.max(-6, Math.min(6, dx)), y: Math.max(-4, Math.min(4, dy)) });
  }

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      className={cn("inline-block transition-transform duration-150 ease-out", className)}
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
    >
      {children}
    </div>
  );
}

/** React Bits-inspired FadeContent scroll reveal */
export function FadeContent({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          io.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        "transition-all duration-500 ease-out",
        visible ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
