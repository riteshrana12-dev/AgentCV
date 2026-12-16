import { AudioLines, LoaderCircle, Mic2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function InterviewLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-6" role="status" aria-live="polite">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-3">
          <Badge variant="secondary" className="rounded-full"><AudioLines className="mr-1 size-3.5" /> Voice interview</Badge>
          <div className="space-y-2"><h1 className="text-3xl font-semibold tracking-tight">Preparing your interview room</h1><p className="text-sm text-muted-foreground">Loading your role context and getting the voice session ready…</p></div>
        </div>
        <Badge variant="outline" className="w-fit rounded-full"><LoaderCircle className="mr-2 size-3.5 animate-spin" /> Opening session</Badge>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.28fr)]">
        <Card className="overflow-hidden">
          <CardHeader className="border-b bg-gradient-to-br from-primary/[0.08] to-card">
            <div className="flex items-center gap-3"><span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Mic2 className="size-6" /></span><div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-3 w-24" /></div></div>
          </CardHeader>
          <CardContent className="space-y-5 p-5">
            <div className="flex min-h-28 items-center justify-center rounded-xl border bg-muted/20"><LoaderCircle className="size-6 animate-spin text-primary" /></div>
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-2 w-full" />
            <Skeleton className="h-11 w-full rounded-lg" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-5 p-5 sm:p-6">
            <div className="flex gap-2"><Skeleton className="h-9 w-28" /><Skeleton className="h-9 w-28" /></div>
            <Skeleton className="h-[26rem] w-full rounded-xl" />
          </CardContent>
        </Card>
      </div>
      <span className="sr-only">Your interview room is loading.</span>
    </div>
  );
}
