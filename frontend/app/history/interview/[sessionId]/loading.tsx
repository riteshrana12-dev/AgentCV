import { LoaderCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function InterviewHistoryLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-5" role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin text-primary" />
        Loading interview details…
      </div>
      <Skeleton className="h-36 w-full rounded-2xl" />
      <Skeleton className="h-[28rem] w-full rounded-2xl" />
      <span className="sr-only">Loading interview history</span>
    </div>
  );
}
