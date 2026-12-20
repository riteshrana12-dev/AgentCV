import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export default function RoadmapsLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8" aria-label="Loading learning roadmaps">
      <div className="space-y-4">
        <Skeleton className="h-7 w-36" />
        <Skeleton className="h-14 w-3/4 max-w-2xl" />
        <Skeleton className="h-12 w-full max-w-2xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((item) => <Skeleton key={item} className="h-32 w-full rounded-xl" />)}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {[0, 1, 2, 3].map((item) => (
          <Card key={item} className="border-2">
            <CardHeader className="gap-3">
              <div className="flex justify-between gap-3"><Skeleton className="h-6 w-28" /><Skeleton className="size-9 rounded-lg" /></div>
              <Skeleton className="h-8 w-3/4" />
              <Skeleton className="h-12 w-full" />
            </CardHeader>
            <CardContent className="flex justify-between border-t pt-4"><Skeleton className="h-5 w-40" /><Skeleton className="h-9 w-24" /></CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
