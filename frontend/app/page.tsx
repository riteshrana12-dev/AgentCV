import Link from "next/link";
import {
  ArrowRight,
  AudioLines,
  BriefcaseBusiness,
  Check,
  FileCheck2,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const capabilities = [
  {
    icon: FileCheck2,
    number: "01",
    title: "Make your resume match the role",
    description: "Compare ATS scores, see the evidence behind the match, and preview your original and tailored resumes together.",
    href: "/resume",
    action: "Explore resume optimizer",
    accent: "from-violet-500/20 via-fuchsia-500/10 to-transparent",
    iconStyle: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  {
    icon: AudioLines,
    number: "02",
    title: "Practice saying it out loud",
    description: "Meet a voice interviewer with your resume and job description in context, then build confidence one answer at a time.",
    href: "/mock-interview/session-context-creation",
    action: "Set up a mock interview",
    accent: "from-cyan-500/20 via-teal-500/10 to-transparent",
    iconStyle: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
  },
];

const waves = [18, 30, 22, 42, 27, 50, 34, 21, 44, 30, 52, 25, 39, 19, 32, 47, 23, 36, 20, 43, 28, 49, 24, 34];

export default function Home() {
  return (
    <div className="mx-auto max-w-[1440px] space-y-24 pb-12 pt-2 sm:space-y-32 sm:pb-20">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-[#10111c] text-white shadow-2xl shadow-violet-950/15 sm:rounded-[2.5rem]">
        <div className="home-grid pointer-events-none absolute inset-0 opacity-50" />
        <div className="ambient-drift pointer-events-none absolute -right-28 -top-36 size-[36rem] rounded-full bg-violet-600/30 blur-[110px]" />
        <div className="pointer-events-none absolute -bottom-52 left-1/4 size-[34rem] rounded-full bg-cyan-500/20 blur-[110px]" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/[0.045] via-transparent to-violet-400/[0.06]" />

        <div className="relative grid min-h-[660px] items-center gap-12 px-6 py-14 sm:px-12 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:px-16">
          <div className="animate-in fade-in-0 slide-in-from-bottom-4 duration-700 relative z-10 max-w-2xl space-y-8">
            <Badge className="rounded-full border border-white/10 bg-white/[0.08] px-3 py-1.5 text-white hover:bg-white/[0.12]">
              <Sparkles className="mr-1.5 size-3.5 text-cyan-300" /> A clearer path to your next role
            </Badge>
            <div className="space-y-5">
              <h1 className="text-5xl font-semibold leading-[1.02] tracking-[-0.055em] sm:text-6xl lg:text-[4.6rem]">
                Don’t just apply.
                <span className="mt-2 block bg-gradient-to-r from-violet-200 via-cyan-100 to-teal-200 bg-clip-text text-transparent">Arrive prepared.</span>
              </h1>
              <p className="max-w-xl text-base leading-7 text-slate-300 sm:text-lg sm:leading-8">
                Turn a job description into a stronger resume, a smarter application, and an interview you’ve already practiced.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button size="lg" className="group h-12 rounded-xl bg-white px-5 text-[#171526] hover:bg-cyan-50" render={<Link href="/resume" />}>
                Tailor my resume <ArrowRight className="transition-transform duration-200 group-hover:translate-x-1" />
              </Button>
              <Button variant="outline" size="lg" className="h-12 rounded-xl border-white/20 bg-white/[0.04] px-5 text-white hover:border-white/40 hover:bg-white/10 hover:text-white" render={<Link href="/mock-interview/session-context-creation" />}>
                <AudioLines className="text-cyan-200" /> Practice an interview
              </Button>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-3 pt-1 text-sm text-slate-300">
              {["Role-specific insight", "Real resume previews", "Voice interview practice"].map((item) => (
                <span key={item} className="inline-flex items-center gap-2"><span className="flex size-4 items-center justify-center rounded-full bg-emerald-300/15"><Check className="size-3 text-emerald-300" /></span>{item}</span>
              ))}
            </div>
          </div>

          <div className="relative mx-auto flex min-h-[390px] w-full max-w-[560px] items-center justify-center lg:min-h-[500px]">
            <div className="absolute inset-4 rounded-full border border-white/[0.08]" />
            <div className="absolute inset-12 rounded-full border border-dashed border-cyan-200/15" />
            <div className="absolute size-64 rounded-full bg-violet-500/25 blur-[75px]" />
            <Card className="float-gently relative z-10 w-full max-w-[390px] overflow-hidden rounded-[1.65rem] border-white/15 bg-[#191a28]/90 text-white shadow-2xl shadow-black/40 backdrop-blur-xl">
              <CardContent className="space-y-5 p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <div><p className="text-xs font-medium uppercase tracking-[0.18em] text-slate-400">Your role snapshot</p><p className="mt-1 text-lg font-semibold">Product Engineer</p></div>
                  <span className="flex size-10 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-200"><BriefcaseBusiness className="size-5" /></span>
                </div>
                <div className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                  <div className="relative grid size-24 shrink-0 place-items-center rounded-full" style={{ background: "conic-gradient(#67e8f9 0deg 309deg, rgb(255 255 255 / 0.1) 309deg 360deg)" }}>
                    <div className="grid size-[78px] place-items-center rounded-full bg-[#191a28] text-center"><span className="text-2xl font-semibold leading-none">86</span><span className="mt-1 text-[10px] uppercase tracking-widest text-slate-400">fit score</span></div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-3">
                    <div><p className="text-sm font-medium">Strong match</p><p className="text-xs text-slate-400">Your experience lines up with the role.</p></div>
                    {[{ label: "Experience", value: "88%", width: "88%" }, { label: "Core skills", value: "82%", width: "82%" }].map((item) => (
                      <div key={item.label} className="space-y-1.5"><div className="flex justify-between text-[10px] text-slate-400"><span>{item.label}</span><span>{item.value}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" style={{ width: item.width }} /></div></div>
                    ))}
                  </div>
                </div>
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-300">Interview warm-up</span><span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-300"><span className="size-1.5 animate-pulse rounded-full bg-emerald-300" /> READY WHEN YOU ARE</span></div>
                  <div className="flex h-12 items-center justify-center gap-1 overflow-hidden rounded-xl border border-white/10 bg-white/[0.035] px-4">
                    {waves.map((height, index) => <span key={index} className="waveform-bar w-1 rounded-full bg-gradient-to-t from-violet-400 to-cyan-200" style={{ height: `${height}%`, animationDelay: `${index * 37}ms` }} />)}
                  </div>
                </div>
              </CardContent>
            </Card>
            <div className="animate-in fade-in-0 zoom-in-95 duration-700 absolute left-0 top-10 z-20 hidden rounded-2xl border border-white/10 bg-[#202130]/95 p-3.5 shadow-xl backdrop-blur-xl sm:block lg:-left-5">
              <div className="flex items-center gap-3"><div className="flex size-9 items-center justify-center rounded-xl bg-violet-300/10 text-violet-200"><MessageSquareText className="size-4" /></div><div><p className="text-xs font-medium">Application kit</p><p className="text-[10px] text-slate-400">Email · Cover letter · LinkedIn</p></div><Check className="ml-2 size-4 text-emerald-300" /></div>
            </div>
            <div className="animate-in fade-in-0 zoom-in-95 duration-700 absolute bottom-9 right-0 z-20 rounded-2xl border border-white/10 bg-[#202130]/95 px-4 py-3 shadow-xl backdrop-blur-xl sm:right-1 lg:-right-2">
              <p className="text-[10px] uppercase tracking-[0.15em] text-slate-400">Next step</p><p className="mt-1 text-sm font-medium">Practice your story <ArrowRight className="ml-1 inline size-3.5 text-cyan-200" /></p>
            </div>
          </div>
        </div>
        <div className="relative border-t border-white/10 bg-white/[0.025] px-6 py-4 sm:px-12">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs text-slate-400 sm:justify-between">
            <span className="uppercase tracking-[0.18em]">One focused workflow</span><span>Resume clarity</span><span className="hidden text-white/20 sm:inline">✳</span><span>Thoughtful outreach</span><span className="hidden text-white/20 sm:inline">✳</span><span>Interview confidence</span>
          </div>
        </div>
      </section>

      <section className="space-y-8">
        <div className="mx-auto max-w-2xl space-y-3 text-center">
          <Badge variant="secondary" className="rounded-full px-3 py-1"><Sparkles className="mr-1 size-3.5" /> Your job search, in focus</Badge>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Every application deserves a little more intention.</h2>
          <p className="text-muted-foreground">Bring your materials and interview practice together, all around the role you want.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {capabilities.map((capability, index) => {
            const Icon = capability.icon;
            return (
              <Card key={capability.number} className={`interactive-card group relative isolate overflow-hidden rounded-[1.75rem] border-border/70 bg-card ${index === 0 ? "animate-in fade-in-0 slide-in-from-bottom-3 duration-700" : "animate-in fade-in-0 slide-in-from-bottom-3 delay-150 duration-700"}`}>
                <div className={`pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br ${capability.accent} opacity-70 transition-opacity duration-300 group-hover:opacity-100`} />
                <CardContent className="flex min-h-[310px] flex-col p-7 sm:p-9">
                  <div className="flex items-center justify-between"><span className="text-xs font-semibold tracking-[0.2em] text-muted-foreground">{capability.number} / PREPARE</span><span className={`flex size-12 items-center justify-center rounded-2xl ${capability.iconStyle} transition-transform duration-300 group-hover:rotate-[-6deg] group-hover:scale-110`}><Icon className="size-6" /></span></div>
                  <div className="mt-12 max-w-lg space-y-3"><h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">{capability.title}</h3><p className="leading-7 text-muted-foreground">{capability.description}</p></div>
                  <Button variant="ghost" className="group/cta mt-auto w-fit px-0 text-primary hover:bg-transparent" render={<Link href={capability.href} />}>
                    {capability.action}<ArrowRight className="transition-transform duration-200 group-hover/cta:translate-x-1" />
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="grid items-center gap-10 overflow-hidden rounded-[2rem] border bg-muted/30 p-7 sm:rounded-[2.5rem] sm:p-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="space-y-5">
          <Badge variant="outline" className="rounded-full"><BriefcaseBusiness className="mr-1 size-3.5" /> The preparation loop</Badge>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">From “I’m interested” to “I’m ready.”</h2>
          <p className="max-w-md leading-7 text-muted-foreground">Use what you already know about yourself to prepare for the job in front of you. Keep the story honest, clear, and yours.</p>
          <Button variant="outline" className="rounded-xl" render={<Link href="/resume/history" />}>View saved resume sessions <ArrowRight /></Button>
        </div>
        <div className="relative grid gap-3 sm:grid-cols-3">
          {[
            { number: "01", title: "Add context", text: "Upload your resume and share the job description.", icon: FileCheck2 },
            { number: "02", title: "Find the story", text: "Review your strengths, gaps, and tailored materials.", icon: MessageSquareText },
            { number: "03", title: "Say it with confidence", text: "Rehearse your experience in a voice interview.", icon: AudioLines },
          ].map((step, index) => {
            const Icon = step.icon;
            return <div key={step.number} className={`interactive-card rounded-2xl border bg-background p-5 shadow-sm ${index === 1 ? "sm:translate-y-7" : ""}`}>
              <div className="flex items-center justify-between"><span className="text-xs font-semibold tracking-[0.18em] text-primary">{step.number}</span><Icon className="size-5 text-muted-foreground transition-transform duration-300 group-hover:scale-110" /></div>
              <h3 className="mt-7 font-semibold">{step.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{step.text}</p>
            </div>;
          })}
        </div>
      </section>

      <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-r from-violet-700 via-indigo-700 to-[#253c77] px-7 py-10 text-white shadow-xl shadow-indigo-900/15 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:rounded-[2.5rem] sm:px-12 sm:py-12">
        <div className="pointer-events-none absolute -right-16 -top-28 size-80 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-1 -top-16 size-56 rounded-full border border-white/10" />
        <div className="relative max-w-2xl space-y-2"><p className="text-sm font-medium text-violet-100">A strong next step starts here</p><h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Make your next application feel like yours.</h2><p className="text-sm leading-6 text-white/75">Start with a resume and role. We’ll help you prepare the rest.</p></div>
        <Button size="lg" className="group relative mt-6 h-12 shrink-0 rounded-xl bg-white px-5 text-indigo-800 hover:bg-indigo-50 sm:mt-0" render={<Link href="/resume" />}>Get started <ArrowRight className="transition-transform duration-200 group-hover:translate-x-1" /></Button>
      </section>
    </div>
  );
}
