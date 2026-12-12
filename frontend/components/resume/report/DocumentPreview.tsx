"use client";

import { useEffect, useRef, useState } from "react";
import { Download, ExternalLink, FileText, Maximize2 } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export type ExpandedPreview = {
  title: string;
  url: string;
  isPdf: boolean;
  isDocx: boolean;
};

export function previewIsPdf(url: string, fileType = "") {
  try {
    return fileType.toLowerCase().includes("pdf") ||
      new URL(url, "https://local.invalid").pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return fileType.toLowerCase().includes("pdf");
  }
}

export function previewIsDocx(url: string, fileType = "") {
  if (fileType.toLowerCase().includes("wordprocessingml")) return true;
  try {
    return new URL(url, "https://local.invalid").pathname.toLowerCase().endsWith(".docx");
  } catch {
    return false;
  }
}

export function DocxPreview({ url }: { url: string }) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const stylesRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function renderDocument() {
      setLoading(true);
      setError("");
      if (!bodyRef.current || !stylesRef.current) return;
      bodyRef.current.replaceChildren();
      stylesRef.current.replaceChildren();
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("The original document could not be loaded.");
        const data = await response.arrayBuffer();
        const { renderAsync } = await import("docx-preview");
        if (cancelled || !bodyRef.current || !stylesRef.current) return;
        await renderAsync(data, bodyRef.current, stylesRef.current, {
          className: "agentcv-docx",
          inWrapper: true,
          breakPages: true,
          renderAltChunks: false,
        });
      } catch {
        if (!cancelled) {
          setError("This Word file could not be previewed. Check that the file URL is accessible, or download it to view it.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void renderDocument();
    return () => { cancelled = true; };
  }, [url]);

  if (error) {
    return (
      <Empty className="h-full min-h-72 rounded-md border bg-background">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FileText /></EmptyMedia>
          <EmptyTitle>Word preview unavailable</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="relative h-full overflow-auto rounded-md border bg-muted/40 p-3 sm:p-5">
      {loading && (
        <div className="absolute inset-x-5 top-5 z-10 space-y-3">
          <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
          <div className="h-3 w-full animate-pulse rounded bg-muted" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
        </div>
      )}
      <div ref={stylesRef} className="hidden" />
      <div ref={bodyRef} className="mx-auto min-h-full max-w-full [&_.agentcv-docx-wrapper]:bg-transparent [&_.agentcv-docx]:mx-auto [&_.agentcv-docx]:shadow-sm" />
    </div>
  );
}

export function DocumentPane({
  title,
  url,
  fileType,
  fileName,
  onExpand,
}: {
  title: string;
  url: string;
  fileType?: string;
  fileName?: string;
  onExpand: (title: string, url: string, isPdf: boolean, isDocx: boolean) => void;
}) {
  const isPdf = previewIsPdf(url, fileType);
  const isDocx = previewIsDocx(url, fileType);

  return (
    <Card className="h-full min-w-0 gap-0 overflow-hidden py-0">
      <CardHeader className="flex flex-row items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <CardTitle className="text-sm">{title}</CardTitle>
          <CardDescription className="truncate">
            {fileName || (isPdf ? "PDF document" : "Original document")}
          </CardDescription>
        </div>
        <ButtonGroup>
          <Button variant="outline" size="icon-sm" aria-label={`Expand ${title} preview`} onClick={() => onExpand(title, url, isPdf, isDocx)}>
            <Maximize2 />
          </Button>
          <Button variant="outline" size="icon-sm" render={<a href={url} target="_blank" rel="noreferrer" />} aria-label={`Open ${title} in a new tab`}>
            <ExternalLink />
          </Button>
        </ButtonGroup>
      </CardHeader>
      <div className="h-[min(68vh,760px)] min-h-[460px] bg-muted/30 p-2">
        {isPdf ? (
          <iframe title={title} src={url} className="h-full w-full rounded-md border bg-background" />
        ) : isDocx ? (
          <DocxPreview url={url} />
        ) : (
          <Empty className="h-full rounded-md border bg-background">
            <EmptyHeader>
              <EmptyMedia variant="icon"><FileText /></EmptyMedia>
              <EmptyTitle>Preview unavailable for this file type</EmptyTitle>
              <EmptyDescription>
                Download the original document to view it. The tailored PDF is available alongside the editable DOCX.
              </EmptyDescription>
            </EmptyHeader>
            <Button variant="outline" render={<a href={url} target="_blank" rel="noreferrer" />}>
              <Download />Open original file
            </Button>
          </Empty>
        )}
      </div>
    </Card>
  );
}
