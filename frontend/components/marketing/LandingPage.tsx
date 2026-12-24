"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { gsap } from "gsap";
import {
  ArrowDownRight, ArrowRight, AudioLines, BookOpenText, Check, FileCheck2, FileSearch,
  GitBranch, MessageCircleMore, Mic2, ScanSearch, Sparkles, Target,
} from "lucide-react";
import { HomeProductShowcase } from "@/components/marketing/HomeProductShowcase";
import InterviewModesFeature from "@/components/marketing/InterviewModesFeature";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const productTabs = [
  { id: "resume", label: "Resume review", icon: FileSearch },
  { id: "interview", label: "Voice interview", icon: Mic2 },
] as const;

const workflow = [
  { number: "01", title: "Bring the role", detail: "Add a resume and the job description you care about.", icon: FileCheck2 },
  { number: "02", title: "See the fit", detail: "Review matched skills, missing evidence, and useful edits.", icon: ScanSearch },
  { number: "03", title: "Tell your story", detail: "Build application drafts and practice role-specific answers.", icon: MessageCircleMore },
  { number: "04", title: "Learn from practice", detail: "Review evidence-based feedback and choose a next step.", icon: Target },
];

const faqs = [
  { question: "Does an ATS score guarantee that a resume passes screening?", answer: "No. ATS scores are estimates for comparing a resume with a job description. AgentCV explains the evidence and gaps it found, but employers use different systems and criteria." },
  { question: "Will AgentCV replace my original resume?", answer: "No. The tailored version is a suggestion. You can compare it with the original, review every change, and keep whichever version represents your experience best." },
  { question: "How does the interview practice work?", answer: "You choose the role context and speak with an interviewer that asks questions based on your resume, job description, and answers. When the session ends, you can request a structured practice report." },
  { question: "Is the interview report a hiring decision?", answer: "No. It is practice feedback based on the saved questions and transcript. It is not a hiring recommendation or a substitute for an employer's evaluation." },
];

function ResumePreview() {
  return (
    <div className="landing-resume-preview" aria-label="Illustrative resume and role comparison">
      <div className="landing-resume-paper">
        <div className="landing-paper-heading"><span /><span /><span /></div>
        <b>RITESH RANA</b>
        <small>SOFTWARE ENGINEER</small>
        <i className="landing-paper-line landing-paper-line--wide" />
        <i className="landing-paper-line" /><i className="landing-paper-line landing-paper-line--short" />
        <strong>EXPERIENCE</strong>
        <i className="landing-paper-line landing-paper-line--wide" /><i className="landing-paper-line" />
        <div className="landing-paper-highlight"><Check /> Relevant project evidence</div>
      </div>
      <motion.div className="landing-match-sticker" animate={{ y: [0, -7, 0], rotate: [-3, 0, -3] }} transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}>
        <span>ROLE FIT</span><b>Skills + evidence</b><div><i /><i /><i /></div>
      </motion.div>
      <motion.div className="landing-voice-sticker" animate={{ y: [0, 6, 0] }} transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}>
        <span className="landing-sticker-icon"><AudioLines /></span><span><b>Practice out loud</b><small>One adaptive question at a time</small></span>
      </motion.div>
      <div className="landing-orbit landing-orbit--one" aria-hidden="true" />
      <div className="landing-orbit landing-orbit--two" aria-hidden="true" />
    </div>
  );
}

function ProductPreview() {
  const [active, setActive] = useState<(typeof productTabs)[number]["id"]>("resume");
  const isResume = active === "resume";

  return (
    <section className="landing-preview-section" aria-labelledby="product-preview-title">
      <div className="landing-section-heading" data-reveal>
        <Badge variant="outline" className="landing-eyebrow"><Sparkles /> A closer look</Badge>
        <h2 id="product-preview-title">See the work behind<br /><em>the next step.</em></h2>
        <p>Explore an illustrative preview of how AgentCV turns role context into clearer materials and more focused practice.</p>
      </div>
      <Tabs value={active} onValueChange={(value) => setActive(value as (typeof productTabs)[number]["id"])} className="landing-preview-tabs">
        <TabsList aria-label="Product preview">
          {productTabs.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id}><Icon aria-hidden="true" /> {label}</TabsTrigger>
          ))}
        </TabsList>
      <TabsContent value={active} className="landing-preview-panel">
        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={active}
          role="tabpanel"
          className={`landing-preview-window ${isResume ? "landing-preview-window--resume" : "landing-preview-window--interview"}`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.28 }}
        >
          <div className="landing-window-top"><span><i /><i /><i /></span><b>{isResume ? "RESUME REVIEW" : "VOICE PRACTICE"}</b><span>ILLUSTRATIVE PREVIEW</span></div>
          {isResume ? (
            <div className="landing-preview-content">
              <div><p className="landing-mono-label">ROLE ALIGNMENT / EXAMPLE</p><h3>Show the evidence that matters.</h3><p className="landing-preview-copy">Compare the job&apos;s requirements with the experience already in your resume.</p>
                <div className="landing-skill-row"><span className="landing-skill landing-skill--matched"><Check /> React</span><span className="landing-skill landing-skill--matched"><Check /> REST APIs</span><span className="landing-skill landing-skill--gap">Testing evidence</span></div>
                <div className="landing-edit-compare"><div><small>BEFORE</small><p>Worked on a shared dashboard.</p></div><ArrowRight /><div><small>REVIEW SUGGESTION</small><p>Built a shared dashboard and connected role-specific data to the interface.</p></div></div>
              </div>
              <div className="landing-score-card"><div className="landing-score-ring"><span>—</span></div><b>Compare, don&apos;t chase a score</b><small>Illustrative only. Your results use your resume and target role.</small></div>
            </div>
          ) : (
            <div className="landing-preview-content landing-preview-content--interview">
              <div className="landing-chat-card"><span className="landing-chat-label"><Mic2 /> AI INTERVIEWER</span><p>Tell me about a React project you are proud of. What was your contribution?</p><span className="landing-chat-label landing-chat-label--candidate"><MessageCircleMore /> YOUR ANSWER</span><p className="landing-answer">I built a shared dashboard. I worked on the interface and connected it to the API.</p><div className="landing-next-question"><ArrowDownRight /><span><b>Then it adapts</b><small>The next question can follow your answer.</small></span></div></div>
              <div className="landing-voice-panel"><div className="landing-voice-orb"><AudioLines /></div><div className="landing-wave" aria-label="Illustrative audio waveform">{Array.from({ length: 25 }, (_, index) => <i key={index} style={{ "--bar": `${18 + ((index * 17) % 60)}%`, "--delay": `${index * 45}ms` } as CSSProperties} />)}</div><Badge variant="secondary">Adaptive voice practice</Badge><p>Questions draw from the role, your resume, and the conversation.</p></div>
            </div>
          )}
        </motion.div>
        </AnimatePresence>
      </TabsContent>
      </Tabs>
    </section>
  );
}

function CapabilityGrid() {
  const shouldReduceMotion = useReducedMotion();
  const appear = shouldReduceMotion ? {} : { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.25 }, transition: { duration: 0.55 } };
  return (
    <section className="landing-capabilities" id="capabilities" aria-labelledby="capabilities-title">
      <div className="landing-section-heading" data-reveal>
        <Badge variant="outline" className="landing-eyebrow"><Sparkles /> One workspace, useful steps</Badge>
        <h2 id="capabilities-title">Make your experience<br /><em>easier to see.</em></h2>
        <p>Role-fit analysis, application writing, and voice practice connect around your real experience.</p>
      </div>
      <div className="landing-bento-grid">
        <motion.article {...appear} className="landing-bento landing-bento--ats">
          <div className="landing-bento-heading"><Badge variant="secondary">01 / Resume analysis</Badge><FileSearch /></div>
          <h3>Read the role.<br />Find your evidence.</h3>
          <p>See matched skills, missing evidence, requirement coverage, and formatting alerts side by side.</p>
          <div className="landing-ats-visual"><span>ROLE REQUIREMENTS</span><i><b>React interfaces</b><Check /></i><i><b>API integration</b><Check /></i><i className="is-gap"><b>Automated testing</b><span>Evidence to strengthen</span></i></div>
        </motion.article>
        <motion.article {...appear} className="landing-bento landing-bento--tailor">
          <div className="landing-bento-heading"><Badge variant="accent">02 / Resume tailoring</Badge><FileCheck2 /></div>
          <h3>Improve the wording.<br />Keep the facts yours.</h3>
          <p>Review suggested bullets, compare both versions, and choose which resume to keep.</p>
          <div className="landing-paper-stack"><div><small>EXISTING BULLET</small><span>Worked on a project with the team.</span></div><ArrowRight /><div><small>REVIEW SUGGESTION</small><span>Built a team project feature and connected it to the product workflow.</span></div></div>
        </motion.article>
        <motion.article {...appear} className="landing-bento landing-bento--skills">
          <div className="landing-bento-heading"><Badge variant="outline">03 / Skill gaps</Badge><Target /></div>
          <h3>See what is present<br />and what needs proof.</h3>
          <div className="landing-skill-map"><span className="is-present">React <Check /></span><span className="is-present">API design <Check /></span><span>Testing evidence</span><span>Team ownership</span><small>Suggestions stay linked to the job description.</small></div>
        </motion.article>
        <motion.article {...appear} className="landing-bento landing-bento--github">
              <div className="landing-bento-heading"><Badge variant="outline">04 / Project context</Badge><GitBranch /></div>
          <h3>Bring your projects<br />into the conversation.</h3>
          <p>When provided, public GitHub repositories and README details can help surface relevant project questions and suggestions.</p>
          <div className="landing-repo-card"><GitBranch /><div><b>project README</b><small>Role-relevant details to review</small></div><ArrowRight /></div>
        </motion.article>
        <motion.article {...appear} className="landing-bento landing-bento--voice">
          <div className="landing-bento-heading"><Badge variant="secondary">05 / Voice interview</Badge><AudioLines /></div>
          <h3>Speak to one question<br />at a time.</h3>
          <p>Choose role-focused practice or revisit learning gaps surfaced by your evaluated interview history.</p>
          <div className="landing-mini-wave" aria-hidden="true">{Array.from({ length: 27 }, (_, index) => <i key={index} style={{ "--bar": `${16 + ((index * 23) % 72)}%`, "--delay": `${index * 38}ms` } as CSSProperties} />)}</div>
        </motion.article>
        <motion.article {...appear} className="landing-bento landing-bento--report">
          <div className="landing-bento-heading"><Badge variant="accent">06 / Practice report</Badge><ScanSearch /></div>
          <h3>Turn a practice session<br />into next steps.</h3>
          <div className="landing-report-rubric"><span>Technical accuracy</span><span>Answer relevance</span><span>Communication</span><span>Problem solving</span><span>Practical application</span><span>Knowledge depth</span></div>
          <small>Illustrative report layout. The actual report is based on the interview transcript.</small>
        </motion.article>
      </div>
    </section>
  );
}

function HowItWorks() {
  const shouldReduceMotion = useReducedMotion();
  return (
    <section className="landing-how" id="how-it-works" aria-labelledby="how-title">
      <div className="landing-section-heading" data-reveal>
        <Badge variant="outline" className="landing-eyebrow"><ArrowRight /> A clear path through preparation</Badge>
        <h2 id="how-title">From the role<br /><em>to your response.</em></h2>
        <p>Each step helps you prepare a specific part of your application, then practise explaining it.</p>
      </div>
      <div className="landing-process">
        {!shouldReduceMotion && <svg className="landing-process-line" viewBox="0 0 1000 180" preserveAspectRatio="none" aria-hidden="true"><motion.path d="M15 100 C120 5 170 5 265 100 S415 195 515 100 665 5 765 100 890 190 985 75" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="6 8" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.4, ease: "easeInOut" }} /></svg>}
        {workflow.map(({ number, title, detail, icon: Icon }, index) => (
          <motion.article key={number} className={`landing-process-step landing-process-step--${index + 1}`} initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: index * 0.08 }}>
            <span className="landing-process-number">{number}</span><span className="landing-process-icon"><Icon /></span><h3>{title}</h3><p>{detail}</p>
          </motion.article>
        ))}
      </div>
      <p className="landing-process-note">A product walkthrough, not a live processing indicator.</p>
    </section>
  );
}

function RoadmapFeature() {
  const reduceMotion = useReducedMotion();
  const stages = [
    { number: "01", title: "Start with interview evidence", text: "Generate a roadmap from the completed interview evaluation, so the plan starts with the skills and gaps surfaced in your practice.", icon: ScanSearch, color: "bg-[#D4FA52]" },
    { number: "02", title: "Get focused learning goals", text: "Each goal includes its skill, priority, rationale, and the interview evidence behind it, with practical steps and estimated time.", icon: Target, color: "bg-[#C7B5FF]" },
    { number: "03", title: "Learn and track your steps", text: "Review documentation topics and optional video links, mark steps complete, and return to saved progress whenever you need.", icon: BookOpenText, color: "bg-[#FFAD85]" },
  ];

  return (
    <section className="mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 lg:px-12 lg:py-28" aria-labelledby="roadmap-feature-title">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-end">
        <div>
          <Badge variant="outline" className="gap-2"><Target className="size-4" /> After the interview</Badge>
          <h2 id="roadmap-feature-title" className="mt-5 max-w-xl text-4xl font-bold leading-[1.02] tracking-[-0.05em] sm:text-5xl">Turn feedback into a <span className="text-primary">learning plan.</span></h2>
        </div>
        <p className="max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">When you request a roadmap, AgentCV uses your completed interview evaluation to shape a practical plan. It keeps the reasoning visible and lets you track the learning steps over time.</p>
      </div>
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {stages.map(({ number, title, text, icon: Icon, color }, index) => (
          <motion.article
            key={number}
            initial={reduceMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: reduceMotion ? 0 : 0.38, delay: reduceMotion ? 0 : index * 0.1 }}
            className="group min-w-0 rounded-2xl border-2 border-foreground bg-card p-5 shadow-[var(--shadow-offset)] transition-transform duration-200 hover:-translate-y-1 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="font-mono text-sm font-bold tracking-wide text-muted-foreground">{number} / ROADMAP</span>
              <span className={`grid size-12 shrink-0 place-items-center rounded-xl border-2 border-foreground text-[#171717] shadow-[3px_3px_0_#171717] ${color}`}><Icon className="size-5" /></span>
            </div>
            <h3 className="mt-7 text-xl font-bold tracking-tight sm:text-2xl">{title}</h3>
            <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">{text}</p>
            <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><motion.div initial={reduceMotion ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }} transition={{ duration: reduceMotion ? 0 : 0.65, delay: reduceMotion ? 0 : 0.15 + index * 0.1 }} className={`h-full origin-left ${color}`} /></div>
          </motion.article>
        ))}
      </div>
    </section>
  );
}

function LandingFaq() {
  return (
    <section className="landing-faq" id="faq" aria-labelledby="faq-title">
      <div className="landing-section-heading"><Badge variant="outline" className="landing-eyebrow">Good questions to start with</Badge><h2 id="faq-title">Useful, honest<br /><em>by design.</em></h2></div>
      <Accordion className="landing-faq-list" defaultValue={["faq-0"]}>
        {faqs.map(({ question, answer }, index) => (
          <AccordionItem key={question} value={`faq-${index}`} className="landing-faq-item">
            <AccordionTrigger>{question}</AccordionTrigger>
            <AccordionContent><p>{answer}</p></AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

export function LandingPage() {
  const shouldReduceMotion = useReducedMotion();
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const [heroIntroReady, setHeroIntroReady] = useState(false);

  useEffect(() => {
    if (!headlineRef.current) return;
    const hero = headlineRef.current.closest<HTMLElement>(".landing-hero");
    if (!hero) return;
    const careerLine = hero.querySelector<HTMLElement>(".landing-career-line");
    const chars = headlineRef.current.querySelectorAll<HTMLElement>(".landing-char");
    const art = hero.querySelector<HTMLElement>(".landing-hero-art");
    const supportingCopy = hero.querySelectorAll<HTMLElement>(".landing-hero-kicker, .landing-hero-description, .landing-hero-actions, .landing-proof-notes, .landing-hero-bottom");
    const scope = gsap.context(() => {
      gsap.set([careerLine, art, ...supportingCopy], { autoAlpha: 0 });
      gsap.set(supportingCopy, { y: 12 });
      gsap.set(chars, { yPercent: 70, opacity: 0 });
      const playIntro = () => {
        setHeroIntroReady(true);
        if (shouldReduceMotion) {
          gsap.set([careerLine, art, ...supportingCopy, ...chars], { clearProps: "all" });
          return;
        }
        const timeline = gsap.timeline();
        timeline.fromTo(art,
          { autoAlpha: 0, scale: 0.93, rotateY: 7, z: -36, transformOrigin: "50% 50%" },
          { autoAlpha: 1, scale: 1, rotateY: 0, z: 0, duration: 0.9, ease: "power2.out", force3D: true },
        );
        timeline.fromTo(careerLine,
          { x: -48, autoAlpha: 0 },
          { x: 0, autoAlpha: 1, duration: 0.68, ease: "power2.out", force3D: true },
        );
        timeline.to(chars, { yPercent: 0, opacity: 1, duration: 0.56, stagger: 0.07, ease: "power2.out", force3D: true });
        timeline.to(supportingCopy, { autoAlpha: 1, y: 0, duration: 0.52, stagger: 0.11, ease: "power2.out" }, ">-0.05");
      };
      if (document.readyState === "complete") {
        requestAnimationFrame(playIntro);
      } else {
        window.addEventListener("load", playIntro, { once: true });
      }
      return () => window.removeEventListener("load", playIntro);
    }, hero);
    return () => {
      scope.revert();
    };
  }, [shouldReduceMotion]);

  const renderHeadlineLine = (line: string, highlighted = false) => (
    <span aria-hidden="true" className={highlighted ? "landing-headline-highlight" : "landing-headline-line"}>
      {Array.from(line, (char, index) => (
        <span className="landing-char" key={`${char}-${index}`}>{char === " " ? "\u00a0" : char}</span>
      ))}
    </span>
  );
  return (
    <div className="home-shell phase4-home -mx-4 -my-8 overflow-hidden sm:-mx-6 sm:-my-10">
      <section className="landing-hero" data-intro-pending={!heroIntroReady ? "true" : undefined} aria-labelledby="landing-title">
        <div className="landing-hero-copy">
          <div className="landing-hero-kicker">
            <span><Sparkles /> AGENTCV / CAREER PREPARATION</span><span className="landing-kicker-sticker">LESS GUESSWORK. MORE YOU.</span>
          </div>
          <h1 id="landing-title" ref={headlineRef} aria-label="Your career. Supercharged.">
            {shouldReduceMotion ? <><span className="landing-career-line">Your career.</span><span className="landing-headline-highlight">Supercharged.</span></> : <><span className="landing-career-line">Your career.</span>{renderHeadlineLine("Supercharged.", true)}</>}
          </h1>
          <p className="landing-hero-description">
            An intelligent career workspace to tailor your resume, see skill gaps, prepare application messages, and practice with an adaptive voice interviewer.
          </p>
          <div className="landing-hero-actions">
            <Button size="lg" render={<Link href="/signup" />}>Build your next step <ArrowRight /></Button>
            <Button size="lg" variant="outline" render={<Link href="#how-it-works" />}>See how it works <ArrowDownRight /></Button>
          </div>
          <div className="landing-proof-notes"><span><Check /> Evidence-led suggestions</span><span><Check /> You review every draft</span><span><Check /> Reports saved to history</span></div>
        </div>
        <div className="landing-hero-art">
          <ResumePreview />
        </div>
        <div className="landing-hero-bottom"><span>ROLE CONTEXT</span><i /><span>RESUME REVIEW</span><i /><span>VOICE PRACTICE</span></div>
      </section>

      <CapabilityGrid />
      <HowItWorks />
      <RoadmapFeature />
      <InterviewModesFeature />
      <ProductPreview />
      <div className="landing-detailed-workflows"><HomeProductShowcase /></div>
      <LandingFaq />
      <section className="landing-final-cta" aria-labelledby="landing-final-title">
        <div className="landing-final-shape landing-final-shape--one" /><div className="landing-final-shape landing-final-shape--two" />
        <p className="landing-mono-label">AGENTCV / YOUR NEXT MOVE</p>
        <h2 id="landing-final-title">Bring your real experience.<br /><em>Make the next step yours.</em></h2>
        <Button size="lg" render={<Link href="/signup" />}>Get started <ArrowRight /></Button>
      </section>
    </div>
  );
}
