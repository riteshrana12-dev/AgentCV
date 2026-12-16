import Link from "next/link";
import { ArrowRight, BadgeCheck, BookOpenCheck, HeartHandshake } from "lucide-react";
import { Card } from "@/components/ui/card";

export function PricingAboutSection() {
  return (
    <>
      <section className="story-section access-story" id="pricing" data-gsap-reveal>
        <div className="access-copy"><p className="story-eyebrow">Access & pricing</p><h2>Useful prep,<br /><em>without the guesswork.</em></h2><p>AgentCV is available to explore now. A paid plan and pricing are not published yet; we will make the costs and limits clear before introducing them.</p><Link className="story-cta" href="/signup">Create your account <ArrowRight /></Link></div>
        <Card className="access-card"><span className="access-card__icon"><BadgeCheck /></span><small>AGENTCV / ACCESS</small><h3>Start with your next opportunity</h3><p>Try resume analysis, application drafts, and interview practice from one career-prep workspace.</p><ul><li><BookOpenCheck /> Review your work before using it</li><li><HeartHandshake /> Keep every claim grounded in your experience</li></ul><span className="access-card__note">Pricing details will be posted here when available.</span></Card>
      </section>

      <section className="story-about" id="about" data-gsap-reveal>
        <div><p className="story-eyebrow">About AgentCV</p><h2>Career prep should help you tell your story, not make one up.</h2></div>
        <div><p>AgentCV brings resume review, role-specific application writing, and voice interview practice together. The product is built around a simple idea: help people see how their real experience connects to a role, then practise explaining that connection with confidence.</p><Link href="/resume">Explore the resume workflow <ArrowRight /></Link></div>
      </section>

      <section className="story-final-cta" data-gsap-reveal><p>YOUR NEXT STEP</p><h2>Start with the opportunity<br />you care about.</h2><div><Link href="/resume">Review your resume <ArrowRight /></Link><Link href="/mock-interview/session-context-creation">Practise an interview <ArrowRight /></Link></div></section>
    </>
  );
}
