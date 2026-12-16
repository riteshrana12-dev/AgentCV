"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { gsap } from "gsap";
import { ArrowRight, AtSign, Check, ClipboardCheck, FileText, Mail, MessageSquareText, Sparkles } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";

const formats = [
  { id: "cover", label: "Cover letter", icon: FileText, title: "A focused introduction", body: "Connect the role's priorities to relevant experience from your resume, with room for your own voice and details." },
  { id: "email", label: "Cold email", icon: Mail, title: "A concise first note", body: "Lead with why you are reaching out, add one relevant proof point, and make the next step easy to answer." },
  { id: "linkedin", label: "LinkedIn message", icon: MessageSquareText, title: "A short connection message", body: "Introduce yourself, explain the shared role context, and keep the ask respectful and specific." },
] as const;

export function OutreachWorkflow() {
  const [active, setActive] = useState<(typeof formats)[number]["id"]>("cover");
  const previewRef = useRef<HTMLDivElement>(null);
  const selected = formats.find((item) => item.id === active)!;
  const Icon = selected.icon;

  useEffect(() => {
    if (!previewRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(previewRef.current, { autoAlpha: 0.55, y: 12, rotateX: -2 }, { autoAlpha: 1, y: 0, rotateX: 0, duration: 0.42, ease: "power2.out" });
  }, [active]);

  return (
    <section className="story-section outreach-story" id="outreach-workflow">
      <div className="story-section__heading" data-gsap-reveal>
        <p className="story-eyebrow">02 / Application writing</p>
        <h2>One role context.<br /><em>Three ways to reach out.</em></h2>
        <p>Use the resume and job context you already provided to draft a cover letter, cold email, and LinkedIn message. Read, edit, and make every draft yours.</p>
      </div>

      <Tabs value={active} onValueChange={(value) => setActive(value as (typeof formats)[number]["id"])} className="outreach-layout">
        <div className="outreach-copy" data-gsap-reveal>
          <Card className="outreach-context-card"><span><Sparkles /></span><div><b>Shared context</b><p>Target role + job description + relevant resume evidence</p></div></Card>
          <div className="outreach-flow"><div><i>1</i><span><b>Choose a format</b><small>Letter, email, or direct message</small></span></div><div><i>2</i><span><b>Review the draft</b><small>Check claims, tone, and specifics</small></span></div><div><i>3</i><span><b>Make it yours</b><small>Edit before you copy or send</small></span></div></div>
          <Link className="story-cta" href="/resume">Build your application materials <ArrowRight /></Link>
        </div>

        <div className="outreach-demo" data-gsap-reveal>
          <TabsList className="outreach-tabs" aria-label="Preview outreach formats">
            {formats.map((item) => { const TabIcon = item.icon; return <TabsTrigger value={item.id} key={item.id}><TabIcon />{item.label}</TabsTrigger>; })}
          </TabsList>
          <TabsContent value={active} ref={previewRef} id="outreach-preview">
          <Card className="outreach-letter">
            <div className="outreach-letter__top"><span><Icon /> {selected.label.toUpperCase()}</span><b><ClipboardCheck /> EDITABLE DRAFT</b></div>
            <div className="outreach-letter__body"><small>TO: HIRING TEAM</small><h3>{selected.title}</h3><p>{selected.body}</p><div className="outreach-source"><AtSign /><span><b>Drafting inputs</b><small>Role requirements · relevant projects · demonstrated skills</small></span><Check /></div></div>
            <footer><span>Review every detail before sending.</span><span><i /> Built from your context</span></footer>
          </Card>
          </TabsContent>
          <div className="outreach-sticker" data-gsap-float><Check /> Your experience stays yours</div>
        </div>
      </Tabs>
    </section>
  );
}
