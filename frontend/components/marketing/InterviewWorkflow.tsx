import Link from "next/link";
import { ArrowRight, AudioLines, BrainCircuit, Check, ClipboardList, Mic2, MessageSquareText, Play, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/card";

const rubric = [
  ["Technical accuracy", "Are concepts and details correct?"],
  ["Problem solving", "Does the answer show a sound approach?"],
  ["Communication", "Is the explanation clear and structured?"],
  ["Answer relevance", "Does it address the question asked?"],
  ["Depth of knowledge", "Does it explain the reasoning behind choices?"],
  ["Practical application", "Can the candidate connect ideas to real work?"],
];

export function InterviewWorkflow() {
  return (
    <section className="story-section interview-story" id="interview-workflow">
      <div className="story-section__heading" data-gsap-reveal>
        <p className="story-eyebrow">03 / Voice interview practice</p>
        <h2>Questions that respond<br /><em>to your experience.</em></h2>
        <p>Set the role, seniority, and focus. The interviewer uses your resume and job description to ask one question at a time, listens to your answer, and adapts the next turn.</p>
      </div>

      <div className="interview-process" data-gsap-reveal>
        <div className="interview-process__steps">
          <article><span><ClipboardList /></span><small>01 / SET THE SCENE</small><h3>Give it the role context</h3><p>Position, level, job description, resume, and optional GitHub username.</p></article>
          <article><span><AudioLines /></span><small>02 / HAVE A CONVERSATION</small><h3>Speak naturally</h3><p>Hear a spoken question, answer by voice, and follow the live transcript as the conversation continues.</p></article>
          <article><span><BrainCircuit /></span><small>03 / REVIEW THE REPORT</small><h3>Turn practice into next steps</h3><p>Request an evaluation after the session. A queued job reviews the saved conversation, streams progress, and saves the report to history.</p></article>
        </div>

        <Card className="interview-conversation">
          <header><span className="interview-live-dot" /> SAMPLE INTERVIEW TURN <span>Frontend Engineer</span></header>
          <div className="interview-bubble interview-bubble--agent"><span><Mic2 /></span><div><small>AI INTERVIEWER</small><p>Tell me about a React project you are proud of. What was your contribution?</p></div></div>
          <div className="interview-bubble interview-bubble--candidate"><span><MessageSquareText /></span><div><small>YOUR ANSWER · TRANSCRIPT</small><p>I built a shared project dashboard. I worked on the interface and connected it to the API.</p></div></div>
          <div className="interview-followup"><Play /><span><b>Then it follows up</b><small>The next question can build on what you just said.</small></span><span className="interview-followup__arrow">↳</span></div>
          <footer><ShieldCheck /> Sample conversation for illustration · questions depend on your session context</footer>
        </Card>
      </div>

      <div className="evaluation-section" data-gsap-reveal>
        <div className="evaluation-heading"><p className="story-eyebrow">After the interview</p><h3>What the report looks at</h3><p>Evaluation is grounded in the recorded questions and answers. It is feedback for practice, not a hiring decision.</p></div>
        <div className="evaluation-rubric">
          {rubric.map(([title, description], index) => <article key={title}><span>0{index + 1}</span><div><b>{title}</b><small>{description}</small></div><i /></article>)}
        </div>
        <div className="evaluation-extras"><div><b><Check /> Evidence by question</b><span>Answer relevance, evidence, feedback, and ideal answer points</span></div><div><b><Check /> Role alignment</b><span>Requirements covered and relevant resume claims</span></div><div><b><Check /> Communication</b><span>Clarity, structure, and conciseness notes</span></div><div><b><Check /> Speech observations</b><span>Filler words, average answer length, and hedging from transcript text</span></div><div><b><Check /> Next steps</b><span>Strengths, improvement areas, practice questions, and learning roadmap</span></div></div>
      </div>

      <div className="interview-cta-row" data-gsap-reveal><span>Set up a practice session when you are ready.</span><Link className="story-cta story-cta--light" href="/mock-interview/session-context-creation">Explore interview practice <ArrowRight /></Link></div>
    </section>
  );
}
