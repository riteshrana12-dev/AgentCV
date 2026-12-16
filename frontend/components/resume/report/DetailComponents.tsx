"use client";

import { useMemo, useState } from "react";
import { Clipboard, Search } from "lucide-react";
import { toast } from "sonner";
import { AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { asRecord, asString, asStringList, type JsonRecord } from "@/types/resume";
import { titleCase } from "./utils";

function CopyAction({ text, label }: { text: string; label: string }) {
  async function copy() {
    try { await navigator.clipboard.writeText(text); toast.success(`${label} copied`); }
    catch { toast.error("Could not copy to clipboard"); }
  }
  return <Button variant="outline" size="sm" onClick={copy}><Clipboard />Copy</Button>;
}

export function RequirementTable({ analysis }: { analysis: JsonRecord }) {
  const [query, setQuery] = useState("");
  const [matchFilter, setMatchFilter] = useState("all");
  const [importanceFilter, setImportanceFilter] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const rows = useMemo(() => Array.isArray(analysis.requirement_analysis) ? analysis.requirement_analysis.map(asRecord) : [], [analysis.requirement_analysis]);
  const filteredRows = useMemo(() => rows.filter((row) => {
    const text = [asString(row.requirement), asString(row.category), ...asStringList(row.evidence_from_resume)].join(" ").toLowerCase();
    const match = asString(row.candidate_match).toLowerCase();
    const importance = asString(row.importance).toLowerCase();
    const matchType = match.includes("strong") ? "strong" : match.includes("partial") ? "partial" : match.includes("missing") || match.includes("none") ? "missing" : "all";
    return (!query.trim() || text.includes(query.trim().toLowerCase())) && (matchFilter === "all" || matchType === matchFilter) && (importanceFilter === "all" || importance === importanceFilter);
  }), [rows, query, matchFilter, importanceFilter]);
  const visibleRows = showAll ? filteredRows : filteredRows.slice(0, 10);

  if (!rows.length) return <p className="py-8 text-center text-sm text-muted-foreground">No requirement analysis was returned.</p>;
  return (
    <div className="space-y-3">
      <div className="resume-studio-requirement-filters">
        <label className="resume-studio-skill-search"><Search aria-hidden="true" /><Input value={query} onChange={(event) => { setQuery(event.target.value); setShowAll(false); }} placeholder="Search requirement or evidence" aria-label="Search job requirements" /></label>
        <label>Match <Select value={matchFilter} onValueChange={(value) => { if (value) { setMatchFilter(value); setShowAll(false); } }}><SelectTrigger aria-label="Filter requirements by match" className="resume-filter-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All matches</SelectItem><SelectItem value="strong">Strong</SelectItem><SelectItem value="partial">Partial</SelectItem><SelectItem value="missing">Missing</SelectItem></SelectContent></Select></label>
        <label>Importance <Select value={importanceFilter} onValueChange={(value) => { if (value) { setImportanceFilter(value); setShowAll(false); } }}><SelectTrigger aria-label="Filter requirements by importance" className="resume-filter-select"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All priorities</SelectItem>{[...new Set(rows.map((row) => asString(row.importance).toLowerCase()).filter(Boolean))].map((item) => <SelectItem value={item} key={item}>{titleCase(item)}</SelectItem>)}</SelectContent></Select></label>
      </div>
      {!filteredRows.length ? <p className="py-8 text-center text-sm text-muted-foreground">No requirements match these filters.</p> : <>
        <div className="resume-studio-table-wrap"><Table>
          <TableHeader><TableRow><TableHead>Job requirement</TableHead><TableHead>Priority</TableHead><TableHead>Match</TableHead><TableHead>Resume evidence</TableHead></TableRow></TableHeader>
          <TableBody>{visibleRows.map((row, index) => <TableRow key={`${asString(row.requirement)}-${index}`}>
            <TableCell className="min-w-48 whitespace-normal font-medium">{asString(row.requirement)}<span className="mt-1 block text-xs font-normal text-muted-foreground">{titleCase(asString(row.category))}</span></TableCell>
            <TableCell><Badge variant="outline">{titleCase(asString(row.importance)) || "Not provided"}</Badge></TableCell>
            <TableCell><Badge className="resume-studio-match-badge" data-match={asString(row.candidate_match).toLowerCase()} variant="outline">{titleCase(asString(row.candidate_match)) || "Not assessed"}</Badge></TableCell>
            <TableCell className="min-w-64 whitespace-normal">{asStringList(row.evidence_from_resume).join(" ") || "No direct evidence listed."}</TableCell>
          </TableRow>)}</TableBody>
        </Table></div>
        {filteredRows.length > 10 && <Button variant="outline" onClick={() => setShowAll((value) => !value)}>{showAll ? "Show fewer requirements" : `Show all ${filteredRows.length} requirements`}</Button>}
      </>}
    </div>
  );
}

export function OutreachDraft({ title, value }: { title: string; value: string }) {
  return <AccordionItem value={title} className="rounded-xl border px-4"><AccordionTrigger className="py-4 text-base">{title}</AccordionTrigger><AccordionContent>{value ? <div className="space-y-3"><div tabIndex={0} aria-label={`${title} content`} className="hide-scrollbar max-h-80 overflow-y-auto overscroll-contain rounded-lg bg-muted/40 p-4"><p className="whitespace-pre-wrap leading-7">{value}</p></div><CopyAction text={value} label={title} /></div> : <p className="py-3 text-muted-foreground">No draft was returned.</p>}</AccordionContent></AccordionItem>;
}
