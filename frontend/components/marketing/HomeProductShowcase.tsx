"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CrossedMarquee } from "@/components/marketing/CrossedMarquee";
import { ResumeWorkflow } from "@/components/marketing/ResumeWorkflow";
import { OutreachWorkflow } from "@/components/marketing/OutreachWorkflow";
import { InterviewWorkflow } from "@/components/marketing/InterviewWorkflow";
import { PricingAboutSection } from "@/components/marketing/PricingAboutSection";

export function HomeProductShowcase() {
  const root = useRef<HTMLDivElement>(null);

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
      gsap.utils.toArray<HTMLElement>("[data-gsap-float]").forEach((element, index) => {
        gsap.to(element, { y: index % 2 ? -8 : 8, duration: 3.2 + index * 0.25, repeat: -1, yoyo: true, ease: "sine.inOut" });
      });
    }, root);
    return () => scope.revert();
  }, []);

  return (
    <div ref={root} className="product-story">
      <CrossedMarquee />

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
