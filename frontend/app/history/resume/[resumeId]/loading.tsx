import { LoaderCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function ResumeHistoryLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-5" role="status" aria-live="polite">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin text-primary" />
        Loading resume analysis…
      </div>
      <Skeleton className="h-48 w-full rounded-2xl" />
      <Skeleton className="h-[32rem] w-full rounded-2xl" />
      <span className="sr-only">Loading saved resume analysis</span>
    </div>
  );
}
