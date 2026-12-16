"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ResumeWorkflow } from "@/components/marketing/ResumeWorkflow";
import { OutreachWorkflow } from "@/components/marketing/OutreachWorkflow";
import { InterviewWorkflow } from "@/components/marketing/InterviewWorkflow";
import { PricingAboutSection } from "@/components/marketing/PricingAboutSection";

const marquee = ["RESUME REVIEW", "ROLE MATCH", "EVIDENCE-LED EDITS", "APPLICATION WRITING", "VOICE INTERVIEW", "ACTIONABLE FEEDBACK"];
const reverseMarquee = ["FRONTEND DEVELOPER", "BACKEND DEVELOPER", "FULL-STACK ENGINEER", "SOFTWARE ENGINEER", "DATA ANALYST", "QA ENGINEER", "AI / ML ENGINEER", "DEVOPS ENGINEER", "PRODUCT MANAGER"];

export function HomeProductShowcase() {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const reverseTrack = useRef<HTMLDivElement>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const scope = gsap.context(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) return;
      gsap.utils.toArray<HTMLElement>("[data-gsap-reveal]").forEach((element) => {
        gsap.fromTo(element, { autoAlpha: 0, y: 38 }, {
          autoAlpha: 1,
          y: 0,
          duration: 0.8,
          ease: "power3.out",
          scrollTrigger: { trigger: element, start: "top 86%", once: true },
        });
      });
      if (track.current) gsap.to(track.current, { xPercent: -50, duration: 30, ease: "none", repeat: -1 });
      if (reverseTrack.current) {
        gsap.set(reverseTrack.current, { xPercent: -50 });
        gsap.to(reverseTrack.current, { xPercent: 0, duration: 34, ease: "none", repeat: -1 });
      }
      gsap.utils.toArray<HTMLElement>("[data-gsap-float]").forEach((element, index) => {
        gsap.to(element, { y: index % 2 ? -8 : 8, duration: 3.2 + index * 0.25, repeat: -1, yoyo: true, ease: "sine.inOut" });
      });
    }, root);
    return () => scope.revert();
  }, []);

  return (
    <div ref={root} className="product-story">
        <div className="story-marquee-crossing" aria-label="AgentCV product workflow and example roles">
        <div className="story-marquee story-marquee--one">
          <div ref={track} className="story-marquee__track">
            {[0, 1].map((copy) => (
              <div className="story-marquee__group" key={copy} aria-hidden={copy === 1}>
                {marquee.map((item) => <span key={`${copy}-${item}`}>{item}<b aria-hidden="true">•</b></span>)}
              </div>
            ))}
          </div>
        </div>
        <div className="story-marquee story-marquee--two" aria-label="Example roles you can prepare for">
          <div ref={reverseTrack} className="story-marquee__track">
            {[0, 1].map((copy) => (
              <div className="story-marquee__group" key={copy} aria-hidden={copy === 1}>
                {reverseMarquee.map((item) => <span key={`${copy}-${item}`}>{item}<b aria-hidden="true">•</b></span>)}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="story-intro" data-gsap-reveal>
        <p className="story-eyebrow">A practical prep workspace</p>
        <h2>From the first resume scan<br />to the last interview answer.</h2>
        <p>AgentCV helps you understand what a role asks for, present relevant experience clearly, and practise explaining your work.</p>
        <div className="story-route" aria-label="Product journey">
          <span>Understand the role</span><i>→</i><span>Shape your story</span><i>→</i><span>Practise out loud</span>
        </div>
      </div>

      <ResumeWorkflow />
      <OutreachWorkflow />
      <InterviewWorkflow />
      <PricingAboutSection />
    </div>
  );
}
