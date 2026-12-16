"use client";

import Link from "next/link";
import type { CSSProperties } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AudioLines, Check, FileSearch, Sparkles } from "lucide-react";

export function AuthBrandPanel({ mode }: { mode: "signin" | "signup" }) {
  const reduce = useReducedMotion();
  const isNew = mode === "signup";
  return (
    <motion.aside
      className="auth-brand-panel"
      initial={reduce ? false : { opacity: 0, x: -22 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reduce ? 0 : 0.55, ease: "easeOut" }}
    >
      <Link className="auth-brand-wordmark" href="/" aria-label="AgentCV home">
        <span><FileSearch /></span> AgentCV
      </Link>
      <div className="auth-brand-copy">
        <p className="landing-mono-label"><Sparkles /> A CAREER WORKSPACE THAT STARTS WITH YOU</p>
        <h1>{isNew ? <>Your next role<br /><em>starts here.</em></> : <>Pick up where<br /><em>your story left off.</em></>}</h1>
        <p>{isNew ? "Bring a resume and role. Leave with clearer materials and a plan to practice." : "Your resume reviews, application drafts, and interview practice stay together."}</p>
      </div>
      <div className="auth-brand-preview" aria-label="Illustrative AgentCV preview">
        <div className="auth-brand-preview-head"><span>ROLE PREPARATION</span><i><Check /></i></div>
        <div className="auth-brand-preview-row"><span className="auth-preview-icon"><FileSearch /></span><span><b>Resume + job description</b><small>Find relevant evidence and gaps</small></span></div>
        <div className="auth-brand-preview-row"><span className="auth-preview-icon auth-preview-icon--voice"><AudioLines /></span><span><b>Adaptive voice practice</b><small>One question, one answer at a time</small></span></div>
        <div className="auth-brand-preview-wave" aria-hidden="true">{Array.from({ length: 23 }, (_, index) => <i key={index} style={{ "--bar": `${18 + ((index * 19) % 70)}%`, "--delay": `${index * 42}ms` } as CSSProperties} />)}</div>
        <span className="auth-brand-caption">Illustrative product preview</span>
      </div>
      <div className="auth-brand-decoration" aria-hidden="true"><i /><i /><i /></div>
    </motion.aside>
  );
}
