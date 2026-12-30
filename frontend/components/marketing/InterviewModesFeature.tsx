"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { ArrowRight, AudioLines, BrainCircuit, Check, GitBranch, History, Map, Mic2, Sparkles } from "lucide-react";

const modes = [
  {
    id: "01",
    name: "Standard interview",
    label: "ROLE-FOCUSED PRACTICE",
    description: "Bring a resume and job description, or reuse saved context from a previous interview. Choose the interview type, level, and duration.",
    points: ["Questions follow the role and your answers", "Technical, behavioral, or mixed", "Request an evidence-based report after practice"],
    icon: Mic2,
    tone: "lime",
    href: "/mock-interview",
    action: "Explore interview modes",
  },
  {
    id: "02",
    name: "Adaptive interview",
    label: "HISTORY-LED PRACTICE",
    description: "After three eligible evaluated interviews, revisit recurring gaps using past answers and feedback. No new resume or job description is needed.",
    points: ["Fresh questions probe previously difficult concepts", "Saved roadmap progress can add context", "Your answers show what has improved and what still needs practice"],
    icon: BrainCircuit,
    tone: "lavender",
    href: "/mock-interview",
    action: "Explore interview modes",
  },
  {
    id: "03",
    name: "Project interview",
    label: "PROJECT-FOCUSED PRACTICE",
    description: "Choose a public GitHub repository by username and name. Its README, metadata, and recent changes help shape a focused voice interview.",
    points: ["Discuss one project you select", "Explore design choices and trade-offs", "Follow-ups respond to your explanation"],
    icon: GitBranch,
    tone: "peach",
    href: "/mock-interview/project",
    action: "Set up project practice",
  },
];

function HoverText({ children }: { children: string }) {
  const textRef = useRef<HTMLSpanElement>(null);

  function animateText(reverse = false) {
    const characters = textRef.current?.querySelectorAll<HTMLElement>(".interview-modes-char");
    if (!characters?.length) return;
    gsap.killTweensOf(characters);
    gsap.to(characters, {
      y: reverse ? 0 : -2,
      rotate: reverse ? 0 : (index) => (index % 2 ? 1.5 : -1.5),
      duration: reverse ? 0.2 : 0.24,
      stagger: reverse ? 0.004 : 0.009,
      ease: "power2.out",
      overwrite: true,
    });
  }

  return (
    <span
      ref={textRef}
      className="interview-modes-hover-text"
      aria-label={children}
      onPointerEnter={() => animateText()}
      onPointerLeave={() => animateText(true)}
    >
      <span aria-hidden="true">{Array.from(children, (character, index) => <span className="interview-modes-char" key={`${character}-${index}`}>{character === " " ? "\u00a0" : character}</span>)}</span>
    </span>
  );
}

export default function InterviewModesFeature() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return;

    const elements = section.querySelectorAll<HTMLElement>("[data-mode-reveal]");
    gsap.set(elements, { autoAlpha: 0, y: 22 });
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      gsap.to(elements, { autoAlpha: 1, y: 0, duration: 0.58, stagger: 0.1, ease: "power2.out", overwrite: true });
      observer.disconnect();
    }, { threshold: 0.16 });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <section ref={sectionRef} className="interview-modes-feature" aria-labelledby="interview-modes-title">
      <div className="interview-modes-heading" data-mode-reveal>
        <span className="interview-modes-kicker"><Sparkles /> THREE PRACTICE PATHS / ONE VOICE WORKSPACE</span>
        <h2 id="interview-modes-title">Choose how you<br /><em>want to grow.</em></h2>
        <p>Practice for a role, revisit concepts from your interview history, or explain the decisions behind a project you choose.</p>
      </div>
      <div className="interview-modes-grid">
        {modes.map(({ id, name, label, description, points, icon: Icon, tone, href, action }) => (
          <article className={`interview-modes-card interview-modes-card--${tone}`} key={id} data-mode-reveal>
            <div className="interview-modes-card-top"><span>{id} / {label}</span><Icon aria-hidden="true" /></div>
            <h3><HoverText>{name}</HoverText></h3>
            <p className="interview-modes-description">{description}</p>
            <ul>{points.map((point, index) => <li key={point}><span>{index === 0 ? <AudioLines /> : index === 1 ? <History /> : <Check />}</span><p>{point}</p></li>)}</ul>
            {id === "02" && <div className="interview-modes-roadmap"><Map /><span><b>Roadmap is optional context</b><small>Existing progress can guide practice; it is not regenerated here.</small></span></div>}
            <Link className="interview-modes-link" href={href}>{action} <ArrowRight /></Link>
          </article>
        ))}
      </div>
    </section>
  );
}
