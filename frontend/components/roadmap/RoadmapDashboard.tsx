"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpenCheck,
  Clock3,
  Map,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listLearningRoadmaps } from "@/services/learningRoadmap.service";
import type { LearningRoadmap } from "@/types/roadmap";

function generationLabel(status: LearningRoadmap["generationStatus"]) {
  return status
    .replaceAll("_", " ")
    .replace(/^\w/, (value) => value.toUpperCase());
}

function roadmapProgress(roadmap: LearningRoadmap) {
  const steps = roadmap.goals.flatMap((goal) => goal.steps);
  const completed = steps.filter((step) => step.status === "completed").length;
  return { completed, total: steps.length };
}

export function RoadmapDashboard() {
  const [roadmaps, setRoadmaps] = useState<LearningRoadmap[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadRoadmaps = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setRoadmaps(await listLearningRoadmaps());
    } catch {
      setError("Your learning roadmaps could not be loaded.");
      toast.error("Could not load learning roadmaps.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    listLearningRoadmaps()
      .then((items) => {
        if (active) setRoadmaps(items);
      })
      .catch(() => {
        if (active) {
          setError("Your learning roadmaps could not be loaded.");
          toast.error("Could not load learning roadmaps.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeCount = roadmaps.filter(
    (roadmap) => roadmap.status === "active",
  ).length;
  const completedCount = roadmaps.filter(
    (roadmap) => roadmap.status === "completed",
  ).length;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <header className="flex min-w-0 flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="min-w-0 space-y-3">
          <Badge className="gap-1.5 border-foreground bg-[#d4f849] text-[#111] hover:bg-[#d4f849] dark:bg-[#d4f849] dark:text-[#111]">
            <Sparkles className="size-3.5" /> Career growth
          </Badge>
          <div>
            <h1 className="break-words text-3xl font-bold tracking-tight sm:text-4xl">
              Learning roadmaps
            </h1>
            <p className="mt-2 max-w-2xl text-base leading-7 text-muted-foreground">
              Turn interview evidence into practical goals, focused reading, and
              work you can practice.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          render={<Link href="/history?tab=interview" />}
        >
          <BookOpenCheck /> Review interview history
        </Button>
      </header>

      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <Card className="min-w-0 border-l-4 border-l-primary">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-sm text-muted-foreground">Total plans</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {roadmaps.length}
              </p>
            </div>
            <Map className="size-5 text-primary" aria-hidden="true" />
          </CardContent>
        </Card>
        <Card className="min-w-0 border-l-4 border-l-[#b8b3f8]">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-sm text-muted-foreground">In progress</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {activeCount}
              </p>
            </div>
            <Clock3 className="size-5 text-foreground" aria-hidden="true" />
          </CardContent>
        </Card>
        <Card className="min-w-0 border-l-4 border-l-[#ffa678]">
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div>
              <p className="text-sm text-muted-foreground">Completed</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {completedCount}
              </p>
            </div>
            <BookOpenCheck
              className="size-5 text-foreground"
              aria-hidden="true"
            />
          </CardContent>
        </Card>
      </div>

      {loading ? (
        <div
          className="grid min-w-0 gap-4 lg:grid-cols-2"
          aria-label="Loading roadmaps"
        >
          {[0, 1].map((item) => (
            <Card key={item}>
              <CardHeader>
                <Skeleton className="h-5 w-32" />
                <Skeleton className="mt-2 h-8 w-3/4" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : error ? (
        <Card>
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button variant="outline" onClick={() => void loadRoadmaps()}>
              <RefreshCw /> Try again
            </Button>
          </CardContent>
        </Card>
      ) : roadmaps.length === 0 ? (
        <Card className="overflow-hidden border-foreground shadow-[var(--shadow-offset)]">
          <CardContent className="grid gap-6 p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-center">
            <div className="min-w-0">
              <Badge variant="outline" className="mb-3">
                Built from your interview
              </Badge>
              <h2 className="text-2xl font-bold">
                Your next steps, grounded in evidence.
              </h2>
              <p className="mt-2 max-w-2xl leading-7 text-muted-foreground">
                Finish an interview evaluation, then create a roadmap with
                role-specific goals, documentation topics, and optional video
                resources.
              </p>
            </div>
            <Button
              className="w-full sm:w-auto"
              render={<Link href="/history?tab=interview" />}
            >
              Find a completed evaluation <ArrowUpRight />
            </Button>
          </CardContent>
        </Card>
      ) : (
        <section aria-labelledby="roadmap-list-title" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="roadmap-list-title" className="text-xl font-semibold">
                Your plans
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Each plan is tied to an interview evaluation.
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadRoadmaps()}
            >
              <RefreshCw /> Refresh
            </Button>
          </div>
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            {roadmaps.map((roadmap, index) => {
              const progress = roadmapProgress(roadmap);
              const accent =
                index % 3 === 0
                  ? "border-t-[#d4f849]"
                  : index % 3 === 1
                    ? "border-t-[#b8b3f8]"
                    : "border-t-[#ffa678]";
              return (
                <Link
                  key={roadmap.id}
                  href={`/roadmaps/${encodeURIComponent(roadmap.id)}`}
                  className="group block min-w-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring"
                >
                  <Card
                    className={`h-full min-w-0 border-t-4 ${accent} transition-transform duration-200 group-hover:-translate-y-1 group-hover:shadow-[var(--shadow-offset)]`}
                  >
                    <CardHeader className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant={
                            roadmap.generationStatus === "failed"
                              ? "destructive"
                              : "secondary"
                          }
                        >
                          {generationLabel(roadmap.generationStatus)}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {roadmap.targetDurationWeeks
                            ? `${roadmap.targetDurationWeeks} week plan`
                            : "Personalized plan"}
                        </span>
                      </div>
                      <CardTitle className="break-words text-xl transition-colors group-hover:text-primary">
                        {roadmap.title}
                      </CardTitle>
                      {roadmap.summary && (
                        <CardDescription className="line-clamp-3 break-words leading-6">
                          {roadmap.summary}
                        </CardDescription>
                      )}
                    </CardHeader>
                    <CardContent className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                        <span>
                          {roadmap.goals.length}{" "}
                          {roadmap.goals.length === 1 ? "goal" : "goals"}
                        </span>
                        <span>
                          {progress.completed}/{progress.total} steps complete
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-foreground">
                        Open plan{" "}
                        <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                      </span>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
