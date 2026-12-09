"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock3, FileText, Mic2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InterviewHistoryList } from "@/components/history/InterviewHistoryList";
import { ResumeHistoryList } from "@/components/history/ResumeHistoryList";

export function HistoryDashboard() {
  const [activeTab, setActiveTab] = useState("resume");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "interview") {
      setActiveTab("interview");
    }
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-7">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="space-y-3">
          <Badge variant="secondary" className="rounded-full px-3 py-1"><Clock3 className="mr-1 size-3.5" /> Your workspace</Badge>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">History</h1>
            <p className="mt-2 max-w-2xl text-muted-foreground">Return to past resume analyses and interview sessions whenever you need them.</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link href="/resume" />}><Sparkles /> Tailor a resume</Button>
          <Button render={<Link href="/mock-interview/session-context-creation" />}><Mic2 /> New interview</Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="gap-5">
        <TabsList aria-label="History categories" className="h-11 w-full justify-start rounded-xl border bg-card p-1 sm:w-fit">
          <TabsTrigger value="resume" className="gap-2 rounded-lg px-4"><FileText className="size-4" />Resume tailoring</TabsTrigger>
          <TabsTrigger value="interview" className="gap-2 rounded-lg px-4"><Mic2 className="size-4" />Interviews</TabsTrigger>
        </TabsList>
        <TabsContent value="resume" className="mt-0"><ResumeHistoryList showHeader={false} /></TabsContent>
        <TabsContent value="interview" className="mt-0"><InterviewHistoryList /></TabsContent>
      </Tabs>
    </div>
  );
}
