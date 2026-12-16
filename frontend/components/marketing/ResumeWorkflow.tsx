"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { ArrowRight, Check, FileSearch, FileText, Lightbulb, ScanSearch, Sparkles } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";

const stages = [
  { title: "Read the role", note: "Compare your resume with the job description.", icon: FileSearch },
  { title: "Find the evidence", note: "See matched skills, gaps, and supporting experience.", icon: ScanSearch },
  { title: "Improve the story", note: "Review clearer bullets and role-specific recommendations.", icon: Sparkles },
  { title: "Choose what to use", note: "Compare both versions and keep the stronger resume.", icon: Lightbulb },
];

const stageContent = [
  { label: "ROLE REQUIREMENTS", title: "What does this job ask for?", chips: ["React interfaces", "API integration", "Testing", "Team collaboration"], foot: "Requirements are mapped against the experience already in your resume." },
  { label: "MATCH & GAPS", title: "A clear view of your fit", chips: ["Matched: React", "Matched: REST APIs", "Gap: automated testing", "Evidence: collaborative editor"], foot: "Matched and missing skills are grounded in the resume and job description." },
  { label: "BULLET REVIEW", title: "Make the evidence easier to see", chips: ["Weak verbs flagged", "Impact-focused rewrites", "Formatting alerts", "Project suggestions"], foot: "Suggested bullets clarify existing experience; review every edit for accuracy." },
  { label: "SIDE-BY-SIDE DECISION", title: "The tailored version is a suggestion", chips: ["Original preview", "Tailored preview", "Score comparison", "PDF + DOCX export"], foot: "If the original scores better, AgentCV can recommend keeping it." },
];

export function ResumeWorkflow() {
  const [active, setActive] = useState(0);
  const previewRef = useRef<HTMLDivElement>(null);
  const stage = stageContent[active];
  const ActiveIcon = stages[active].icon;

  useEffect(() => {
    if (!previewRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(previewRef.current.querySelector(".workflow-preview__content"), { autoAlpha: 0.55, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.38, ease: "power2.out" });
  }, [active]);

  return (
    <section className="story-section resume-story" id="resume-workflow">
      <div className="story-section__heading" data-gsap-reveal>
        <p className="story-eyebrow">01 / Resume tailoring</p>
        <h2>A job description in.<br /><em>A useful resume review out.</em></h2>
        <p>Upload your resume and add a target job description. AgentCV evaluates the match, explains the gaps, and prepares edits you can inspect before downloading.</p>
      </div>

      <Tabs value={String(active)} onValueChange={(value) => setActive(Number(value))} className="resume-stage-tabs">
      <div className="workflow-layout">
        <div className="workflow-steps-wrap" data-gsap-reveal>
        <TabsList className="workflow-steps" aria-label="Resume tailoring process">
          {stages.map((item, index) => {
            const Icon = item.icon;
            return (
              <TabsTrigger key={item.title} value={String(index)} className="workflow-step">
                <span className="workflow-step__icon"><Icon /></span>
                <span><b>{item.title}</b><small>{item.note}</small></span>
                <span className="workflow-step__number">0{index + 1}</span>
              </TabsTrigger>
            );
          })}
        </TabsList>
          <Link className="story-cta" href="/resume">Review your resume <ArrowRight /></Link>
        </div>

        <TabsContent value={String(active)} ref={previewRef} id="resume-stage-panel" className="workflow-preview resume-preview" data-gsap-reveal>
          <Card className="workflow-preview-card">
          <div className="workflow-preview__bar"><span><i /> <i /> <i /></span><b>RESUME REVIEW / {stage.label}</b><span>YOUR ROLE</span></div>
          <div className="workflow-preview__content">
            <div className="workflow-preview__title"><span className="preview-icon"><ActiveIcon /></span><div><small>{stage.label}</small><h3>{stage.title}</h3></div></div>
            {active === 0 && <div className="requirement-list">{stage.chips.map((chip, index) => <div key={chip}><span>0{index + 1}</span>{chip}<Check /></div>)}</div>}
            {active === 1 && <div className="match-board"><div className="match-column"><b>Found in your resume</b>{stage.chips.slice(0, 2).map((chip) => <span className="match-chip" key={chip}><Check />{chip.replace("Matched: ", "")}</span>)}</div><div className="match-column match-column--gap"><b>Worth strengthening</b>{stage.chips.slice(2).map((chip) => <span className="match-chip" key={chip}>{chip.replace("Gap: ", "").replace("Evidence: ", "")}</span>)}</div></div>}
            {active === 2 && <div className="bullet-compare"><div><small>BEFORE</small><p>Worked on a collaborative editor project.</p></div><span>→</span><div><small>REVIEW THE SUGGESTION</small><p>Built a collaborative editor with React, making shared changes visible across active sessions.</p></div></div>}
            {active === 3 && <div className="resume-papers"><article><span>ORIGINAL RESUME</span><FileText /><i /><i /><i /></article><b>VS</b><article className="resume-papers__tailored"><span>TAILORED VERSION</span><FileText /><i /><i /><i /></article></div>}
            <div className="preview-foot"><span>{stage.foot}</span><b><Check /> Evidence first</b></div>
            <p className="preview-disclaimer">ATS scores are estimates for comparison, not a guarantee of passing an employer&apos;s screening.</p>
          </div>
          </Card>
        </TabsContent>
      </div>
      </Tabs>

      <div className="resume-deliverables" data-gsap-reveal>
        {["Original and tailored ATS estimates", "Matched and missing skills", "Weak verbs and formatting alerts", "Bullet suggestions and project advice", "Original vs tailored recommendation", "PDF and DOCX previews"].map((item, index) => <span key={item}><i>0{index + 1}</i>{item}</span>)}
      </div>
    </section>
  );
}
