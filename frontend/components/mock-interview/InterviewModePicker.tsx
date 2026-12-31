"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  AudioLines,
  BrainCircuit,
  Check,
  Clock3,
  Code2,
  FileSearch,
  History,
  GitBranch,
  Map,
  Mic2,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import api from "@/config/api";
import { useGitHubConnection } from "@/hooks/useGitHubConnection";

const standardDetails = [
  {
    icon: FileSearch,
    text: "Use a resume and job description, or reuse saved context.",
  },
  { icon: Mic2, text: "Choose the role, level, question style, and duration." },
  { icon: AudioLines, text: "Answer aloud; follow-ups adapt to your answers." },
];

const adaptiveDetails = [
  { icon: History, text: "Unlocks after three evaluated interviews." },
  { icon: BrainCircuit, text: "Revisit recurring gaps with fresh questions." },
  {
    icon: Map,
    text: "Past answers, feedback, and roadmap progress guide practice.",
  },
];

const projectDetails = [
  {
    icon: GitBranch,
    text: "Pick a repository connected to your GitHub account.",
  },
  {
    icon: Code2,
    text: "Practise explaining its design, implementation, and trade-offs.",
  },
  {
    icon: AudioLines,
    text: "Use the voice interviewer for project-focused questions.",
  },
];

export default function InterviewModePicker() {
  const reduceMotion = useReducedMotion();
  const github = useGitHubConnection();
  const [eligibility, setEligibility] = useState<{
    eligible: boolean;
    eligibleEvaluations: number;
    requiredEvaluations: number;
  } | null>(null);
  const [eligibilityLoading, setEligibilityLoading] = useState(true);

  useEffect(() => {
    let active = true;

    api
      .get("/adaptive-interview/eligibility")
      .then((response) => {
        if (active) setEligibility(response.data?.eligibility ?? null);
      })
      .catch(() => {
        if (active) setEligibility(null);
      })
      .finally(() => {
        if (active) setEligibilityLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="interview-mode-page">
      <motion.header
        className="interview-mode-intro"
        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduceMotion ? 0 : 0.36 }}
      >
        <Badge className="interview-mode-eyebrow">
          <Sparkles /> VOICE PRACTICE / CHOOSE YOUR PATH
        </Badge>
        <h1>
          Choose how to
          <br />
          <span>practice forward.</span>
        </h1>
        <p>
          Practise for a role, revisit learning gaps, or focus on a project you
          choose.
        </p>
      </motion.header>

      <section className="interview-mode-grid" aria-label="Interview modes">
        <motion.article
          className="interview-mode-card interview-mode-card--standard"
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.42,
            delay: reduceMotion ? 0 : 0.06,
          }}
        >
          <div className="interview-mode-card-top">
            <Badge className="interview-mode-number">01 / STANDARD</Badge>
            <span className="interview-mode-icon">
              <Mic2 />
            </span>
          </div>
          <h2>Practice for a role.</h2>
          <p className="interview-mode-lead">
            Set up a role-focused practice session.
          </p>
          <ul>
            {standardDetails.map(({ icon: Icon, text }) => (
              <li key={text}>
                <span>
                  <Icon />
                </span>
                <p>{text}</p>
              </li>
            ))}
          </ul>
          <div className="interview-mode-footer">
            <span>
              <Check /> Available any time
            </span>
            <Button
              render={<Link href="/mock-interview/session-context-creation" />}
            >
              Set up standard <ArrowRight />
            </Button>
          </div>
        </motion.article>

        <motion.article
          className="interview-mode-card interview-mode-card--adaptive"
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.42,
            delay: reduceMotion ? 0 : 0.14,
          }}
        >
          <div className="interview-mode-card-top">
            <Badge className="interview-mode-number">
              <Sparkles /> 02 / ADAPTIVE
            </Badge>
            <span className="interview-mode-icon">
              <BrainCircuit />
            </span>
          </div>
          <h2>Practice what needs work.</h2>
          <p className="interview-mode-lead">
            Use your history to target what needs practice.
          </p>
          <ul>
            {adaptiveDetails.map(({ icon: Icon, text }) => (
              <li key={text}>
                <span>
                  <Icon />
                </span>
                <p>{text}</p>
              </li>
            ))}
          </ul>
          <div className="interview-mode-footer">
            <span>
              <Clock3 />
              {eligibilityLoading
                ? "Checking your interview history"
                : eligibility?.eligible
                  ? "Built from your interview history"
                  : eligibility
                    ? `${Math.max(0, eligibility.requiredEvaluations - eligibility.eligibleEvaluations)} more evaluated interview${eligibility.requiredEvaluations - eligibility.eligibleEvaluations === 1 ? "" : "s"} to unlock`
                    : "Eligibility check unavailable"}
            </span>
            {eligibility?.eligible ? (
              <Button
                variant="outline"
                render={<Link href="/mock-interview/adaptive" />}
              >
                Explore adaptive <ArrowRight />
              </Button>
            ) : (
              <Button
                variant="outline"
                disabled
                title="Adaptive practice unlocks after three eligible evaluated interviews"
              >
                {eligibilityLoading ? "Checking…" : "Locked"}
              </Button>
            )}
          </div>
        </motion.article>

        <motion.article
          className="interview-mode-card interview-mode-card--project"
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion ? 0 : 0.42,
            delay: reduceMotion ? 0 : 0.22,
          }}
        >
          <div className="interview-mode-card-top">
            <Badge className="interview-mode-number">
              <GitBranch /> 03 / PROJECT
            </Badge>
            <span className="interview-mode-icon">
              <Code2 />
            </span>
          </div>
          <h2>Defend your decisions.</h2>
          <p className="interview-mode-lead">
            Practise a focused conversation about a project you choose.
          </p>
          <ul>
            {projectDetails.map(({ icon: Icon, text }) => (
              <li key={text}>
                <span>
                  <Icon />
                </span>
                <p>{text}</p>
              </li>
            ))}
          </ul>
          <div className="interview-mode-footer">
            <span>
              <GitBranch /> One selected repository
            </span>
            {github.connected ? (
              <Button render={<Link href="/mock-interview/project" />}>
                Set up project <ArrowRight />
              </Button>
            ) : (
              <Button
                type="button"
                onClick={github.connect}
                disabled={github.isChecking}
              >
                {github.isChecking ? "Checking GitHub…" : "Connect GitHub"}
                <ArrowRight />
              </Button>
            )}
          </div>
        </motion.article>
      </section>
    </main>
  );
}
