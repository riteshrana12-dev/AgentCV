import { Clipboard } from "lucide-react";
import { toast } from "sonner";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { asRecord, asString, asStringList, type JsonRecord } from "@/types/resume";
import { titleCase } from "./utils";

function CopyAction({ text, label }: { text: string; label: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  }

  return <Button variant="outline" size="sm" onClick={copy}><Clipboard />Copy</Button>;
}

export function RequirementTable({ analysis }: { analysis: JsonRecord }) {
  const rows = Array.isArray(analysis.requirement_analysis) ? analysis.requirement_analysis.map(asRecord) : [];

  if (!rows.length) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No requirement analysis was returned.</p>;
  }

  return (
    <Table>
      <TableHeader><TableRow><TableHead>Job requirement</TableHead><TableHead>Priority</TableHead><TableHead>Match</TableHead><TableHead>Resume evidence</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((row, index) => (
          <TableRow key={`${asString(row.requirement)}-${index}`}>
            <TableCell className="min-w-48 whitespace-normal font-medium">
              {asString(row.requirement)}
              <span className="mt-1 block text-xs font-normal text-muted-foreground">{titleCase(asString(row.category))}</span>
            </TableCell>
            <TableCell><Badge variant="outline">{titleCase(asString(row.importance)) || "—"}</Badge></TableCell>
            <TableCell>{titleCase(asString(row.candidate_match)) || "—"}</TableCell>
            <TableCell className="min-w-64 whitespace-normal">{asStringList(row.evidence_from_resume).join(" ") || "No direct evidence listed."}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function OutreachDraft({ title, value }: { title: string; value: string }) {
  return (
    <AccordionItem value={title} className="rounded-xl border px-4">
      <AccordionTrigger className="py-4 text-base">{title}</AccordionTrigger>
      <AccordionContent>
        {value ? (
          <div className="space-y-3">
            <div tabIndex={0} aria-label={`${title} content`} className="hide-scrollbar max-h-80 overflow-y-auto overscroll-contain rounded-lg bg-muted/40 p-4">
              <p className="whitespace-pre-wrap leading-7">{value}</p>
            </div>
            <CopyAction text={value} label={title} />
          </div>
        ) : <p className="py-3 text-muted-foreground">No draft was returned.</p>}
      </AccordionContent>
    </AccordionItem>
  );
}
