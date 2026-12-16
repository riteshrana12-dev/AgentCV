"use client";

import { useEffect, useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { AudioLines, BrainCircuit, Check, CircleDashed, Mic2 } from "lucide-react";

export type InterviewerOrbState = "idle" | "listening" | "thinking" | "speaking" | "interrupted" | "reconnecting" | "completed";

type AIInterviewerOrbProps = {
  state: InterviewerOrbState;
  getOutputAmplitude: () => number;
  getInputAmplitude: () => number;
};

export function AIInterviewerOrb({ state, getOutputAmplitude, getInputAmplitude }: AIInterviewerOrbProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (reduceMotion || (state !== "speaking" && state !== "listening")) {
      rootRef.current?.style.setProperty("--audio-level", "0");
      return;
    }
    let frame = 0;
    const update = () => {
      const amplitude = state === "speaking" ? getOutputAmplitude() : getInputAmplitude();
      rootRef.current?.style.setProperty("--audio-level", String(Math.max(0, Math.min(1, amplitude))));
      frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    return () => cancelAnimationFrame(frame);
  }, [getInputAmplitude, getOutputAmplitude, reduceMotion, state]);

  const label = state === "idle" ? "Interviewer ready" : state === "listening" ? "Listening to your answer" : state === "thinking" ? "Preparing the next question" : state === "speaking" ? "Interviewer speaking" : state === "interrupted" ? "You interrupted the interviewer" : state === "reconnecting" ? "Reconnecting to the interviewer" : "Interview complete";
  const Icon = state === "speaking" ? AudioLines : state === "listening" || state === "interrupted" ? Mic2 : state === "thinking" ? BrainCircuit : state === "completed" ? Check : state === "reconnecting" ? CircleDashed : BrainCircuit;

  return (
    <motion.div
      ref={rootRef}
      className="ai-interviewer-orb"
      data-state={state}
      role="img"
      aria-label={label}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reduceMotion ? 0 : 0.55, ease: "easeOut" }}
    >
      <div className="ai-orb-halo" />
      <div className="ai-orb-ripple" />
      <div className="ai-orb-ripple" />
      <div className="ai-orb-core">
        <div className="ai-orb-sweep" />
        <span className="ai-orb-mark"><Icon /></span>
      </div>
    </motion.div>
  );
}
