import PDFDocument from "pdfkit";

type PdfDocument = InstanceType<typeof PDFDocument>;
type RecordValue = Record<string, unknown>;

const CONTENT_WIDTH = 504;
const INK = "#171717";
const MUTED = "#555555";
const LIME = "#d4f849";
const LAVENDER = "#b8b3f8";
const PEACH = "#ffa678";
const MAX_FIELD_LENGTH = 16_000;

function cleanPdfText(value: string): string {
  return value
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "")
    .replace(/[\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/storage:\/\/resumes\/[^\s<>"']*/gi, "[storage URL omitted]")
    .replace(/https?:\/\/[^\s<>"']*\/storage\/v1\/(?:object|render\/image)(?:\/[^\s<>"']*)?/gi, "[storage URL omitted]")
    .slice(0, MAX_FIELD_LENGTH);
}

function record(value: unknown): RecordValue {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : {};
}

function items(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function printable(value: unknown, fallback = "Not provided"): string {
  if (typeof value === "string" && value.trim()) return cleanPdfText(value.trim());
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return fallback;
}

function formatDate(value: unknown): string {
  if (!(value instanceof Date) || Number.isNaN(value.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", { dateStyle: "long", timeStyle: "short" }).format(value);
}

function ensureSpace(doc: PdfDocument, height: number) {
  const contentBottom = doc.page.height - doc.page.margins.bottom;
  if (doc.y + height > contentBottom) doc.addPage();
}

function addCover(doc: PdfDocument, title: string, subtitle: string) {
  doc.rect(0, 0, doc.page.width, 12).fill(LIME);
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(12).text("AGENTCV", 54, 42);
  doc.font("Helvetica-Bold").fontSize(26).text(cleanPdfText(title), 54, 72, { width: CONTENT_WIDTH });
  doc.fillColor(MUTED).font("Helvetica").fontSize(11).text(cleanPdfText(subtitle), 54, doc.y + 8, { width: CONTENT_WIDTH });
  doc.moveDown(1.2);
  doc.strokeColor("#d5d2ca").lineWidth(1).moveTo(54, doc.y).lineTo(558, doc.y).stroke();
  doc.moveDown(1.2);
  doc.fillColor(INK);
}

function addSection(doc: PdfDocument, title: string, accent = LAVENDER) {
  doc.font("Helvetica-Bold").fontSize(14);
  const titleHeight = doc.heightOfString(cleanPdfText(title), { width: 488 });
  ensureSpace(doc, titleHeight + 30);
  doc.moveDown(0.6);
  const y = doc.y;
  doc.roundedRect(54, y, 7, Math.max(19, titleHeight), 3).fill(accent);
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(14)
    .text(cleanPdfText(title), 70, y, { width: 488 });
  doc.y = Math.max(doc.y, y + titleHeight) + 8;
}

function addParagraph(doc: PdfDocument, text: string, options: { size?: number; color?: string; indent?: number } = {}) {
  const value = cleanPdfText(text.trim());
  if (!value) return;
  const width = CONTENT_WIDTH - (options.indent ?? 0);
  doc.font("Helvetica").fontSize(options.size ?? 10.5);
  const height = doc.heightOfString(value, { width, lineGap: 3 });
  ensureSpace(doc, height + 8);
  doc.fillColor(options.color ?? INK).font("Helvetica").fontSize(options.size ?? 10.5)
    .text(value, 54 + (options.indent ?? 0), doc.y, { width, lineGap: 3 });
  doc.moveDown(0.5);
}

function addBullet(doc: PdfDocument, text: string, accent = LIME) {
  const value = cleanPdfText(text.trim());
  if (!value) return;
  doc.font("Helvetica").fontSize(10.5);
  const height = doc.heightOfString(value, { width: CONTENT_WIDTH - 22, lineGap: 3 });
  ensureSpace(doc, height + 8);
  const y = doc.y + 4;
  doc.circle(61, y + 4, 3).fill(accent);
  doc.fillColor(INK).font("Helvetica").fontSize(10.5)
    .text(value, 72, doc.y, { width: CONTENT_WIDTH - 18, lineGap: 3 });
  doc.moveDown(0.35);
}

function addLabelValue(doc: PdfDocument, label: string, value: unknown) {
  const labelText = cleanPdfText(label).toUpperCase();
  const valueText = printable(value);
  doc.font("Helvetica-Bold").fontSize(9);
  const labelHeight = doc.heightOfString(labelText, { width: 128 });
  doc.font("Helvetica").fontSize(10.5);
  const valueHeight = doc.heightOfString(valueText, { width: 374, lineGap: 2 });
  const rowHeight = Math.max(16, labelHeight, valueHeight);
  ensureSpace(doc, rowHeight + 9);
  const startY = doc.y;
  doc.fillColor(MUTED).font("Helvetica-Bold").fontSize(9)
    .text(labelText, 54, startY, { width: 128 });
  doc.fillColor(INK).font("Helvetica").fontSize(10.5)
    .text(valueText, 184, startY, { width: 374, lineGap: 2 });
  doc.y = startY + rowHeight + 5;
  doc.strokeColor("#e2dfd7").lineWidth(0.5)
    .moveTo(54, doc.y).lineTo(558, doc.y).stroke();
  doc.y += 5;
}

function addSubheading(doc: PdfDocument, text: string, color = INK) {
  const value = cleanPdfText(text);
  doc.font("Helvetica-Bold").fontSize(11);
  const height = doc.heightOfString(value, { width: CONTENT_WIDTH, lineGap: 2 });
  ensureSpace(doc, height + 12);
  doc.fillColor(color).font("Helvetica-Bold").fontSize(11)
    .text(value, 54, doc.y, { width: CONTENT_WIDTH, lineGap: 2 });
  doc.moveDown(0.45);
}

function addScore(doc: PdfDocument, label: string, score: unknown) {
  const value = typeof score === "number" && Number.isFinite(score) ? `${Math.round(score)} / 100` : "Not assessed";
  addLabelValue(doc, label, value);
}

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2_048) return null;
  try {
    const url = new URL(value.trim());
    const isHttp = url.protocol === "http:" || url.protocol === "https:";
    const isStorageObject = /\/storage\/v1\/(?:object|render\/image)(?:\/|$)/i.test(url.pathname)
      || url.hostname.toLowerCase().endsWith(".supabase.co")
      || url.hostname.toLowerCase().endsWith(".supabase.in");
    if (!isHttp || url.username || url.password || isStorageObject) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function addResourceLink(doc: PdfDocument, resource: RecordValue) {
  const url = safeHttpUrl(resource.url);
  if (!url) return;
  const title = printable(resource.title, url).slice(0, 240);
  doc.font("Helvetica-Bold").fontSize(10.5);
  const titleHeight = doc.heightOfString(title, { width: 370, lineGap: 2 });
  doc.font("Helvetica").fontSize(8.5);
  const urlHeight = doc.heightOfString(url, { width: 470 });
  ensureSpace(doc, titleHeight + urlHeight + 14);
  const y = doc.y;
  doc.circle(61, y + 5, 3).fill(PEACH);
  doc.fillColor("#315b9b").font("Helvetica-Bold").fontSize(10.5)
    .text(title, 72, y, { width: 370, link: url, underline: true, lineGap: 2 });
  doc.fillColor(MUTED).font("Helvetica").fontSize(8.5)
    .text(url, 72, doc.y + 1, { width: 470, link: url });
  doc.moveDown(0.45);
}

function createPdf(build: (doc: PdfDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "LETTER", margins: { top: 48, right: 54, bottom: 58, left: 54 }, info: { Title: "AgentCV report", Author: "AgentCV" } });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    try {
      build(doc);
      doc.end();
    } catch (error) {
      doc.destroy(error instanceof Error ? error : new Error("Could not build PDF report."));
    }
  });
}

export function buildInterviewEvaluationPdf(input: {
  session: RecordValue;
  evaluation: RecordValue;
  turns: Array<{ idx: number; role: string; text: string }>;
}): Promise<Buffer> {
  return createPdf((doc) => {
    const { session, evaluation, turns } = input;
    const turnByIndex = new Map(turns.map((turn) => [turn.idx, turn]));
    addCover(doc, "Interview evaluation", `${printable(session.position, "Interview")} · ${printable(session.interviewMode, "standard")} practice`);

    addSection(doc, "Session details", LIME);
    addLabelValue(doc, "Role", session.position);
    addLabelValue(doc, "Company", session.companyName ?? "Not specified");
    addLabelValue(doc, "Interview type", session.interviewType);
    addLabelValue(doc, "Level", session.difficulty);
    addLabelValue(doc, "Interview date", formatDate(session.startedAt));
    addScore(doc, "Overall score", evaluation.overallScore);
    addScore(doc, "Assessment coverage", evaluation.assessmentCoverage);
    addParagraph(doc, printable(evaluation.executiveSummary, "No executive summary was saved."));

    const dimensions = record(evaluation.dimensionScores);
    if (Object.keys(dimensions).length) {
      addSection(doc, "Skill profile", LAVENDER);
      for (const [name, score] of Object.entries(dimensions)) addScore(doc, name, score);
    }

    const competencies = items(evaluation.competencyEvaluations).map(record);
    if (competencies.length) {
      addSection(doc, "Competency evidence", LIME);
      for (const competency of competencies) {
        addLabelValue(doc, printable(competency.competency, "Competency"), competency.score);
        addParagraph(doc, printable(competency.summary));
        const refs = items(competency.evidenceTurns).filter((turn): turn is number => typeof turn === "number");
        for (const turnIndex of refs) {
          const turn = turnByIndex.get(turnIndex);
          if (turn?.role === "user") {
            const quote = turn.text.length > 360 ? `${turn.text.slice(0, 357).trimEnd()}…` : turn.text;
            addParagraph(doc, `Candidate turn ${turnIndex}: “${quote}”`, { indent: 12, color: MUTED, size: 9.5 });
          }
        }
      }
    }

    const alignment = record(evaluation.jobAlignmentAnalysis);
    if (Object.keys(alignment).length) {
      addSection(doc, "Role alignment", LAVENDER);
      addScore(doc, "Alignment score", evaluation.jobAlignmentScore);
      addParagraph(doc, printable(alignment.summary));
      for (const [label, key, color] of [
        ["Supported requirements", "matchedRequirements", LIME],
        ["Gaps observed", "missingRequirements", PEACH],
        ["Not assessed", "notAssessed", LAVENDER],
      ] as const) {
        const values = items(alignment[key]).filter((entry): entry is string => typeof entry === "string");
        if (!values.length) continue;
        addParagraph(doc, label, { size: 9.5 });
        values.forEach((value) => addBullet(doc, value, color));
      }
    }

    const questions = items(evaluation.questionEvaluations).map(record);
    if (questions.length) {
      addSection(doc, "Question-by-question feedback", PEACH);
      questions.forEach((question, index) => {
        const questionTurn = typeof question.turnIndex === "number" ? question.turnIndex : null;
        addSubheading(doc, `${index + 1}. ${printable(question.question, "Question")}`);
        const answerIndex = typeof question.answerTurnIndex === "number" ? question.answerTurnIndex : null;
        const answerTurn = answerIndex === null ? undefined : turnByIndex.get(answerIndex);
        const reference = answerIndex === null ? "No answer turn linked" : `Candidate answer · turn ${answerIndex}`;
        addLabelValue(doc, "Assessment", `${printable(question.questionType)} · ${typeof question.score === "number" ? `${Math.round(question.score)}/100` : "Not assessed"}`);
        addParagraph(doc, printable(question.feedback, "No feedback was saved."), { indent: 12 });
        if (question.evidence) {
          const quote = printable(question.evidence);
          addParagraph(doc, `${reference}: “${quote}”`, { indent: 12, color: MUTED, size: 9.5 });
        } else if (answerTurn) {
          addParagraph(doc, `${reference}: ${answerTurn.text}`, { indent: 12, color: MUTED, size: 9.5 });
        }
        if (questionTurn !== null) addParagraph(doc, `Interviewer question turn ${questionTurn}; candidate answer turn ${answerIndex === null ? "not linked" : answerIndex}.`, { indent: 12, color: MUTED, size: 8.5 });
        const idealPoints = items(question.idealAnswerPoints).filter((point): point is string => typeof point === "string");
        if (idealPoints.length) {
          addParagraph(doc, "Answer points to consider", { indent: 12, size: 9.5 });
          idealPoints.forEach((point) => addBullet(doc, point, LAVENDER));
        }
        doc.moveDown(0.35);
      });
    }

    for (const [title, key, accent] of [["Strengths", "strengths", LIME], ["Areas to improve", "weaknesses", PEACH]] as const) {
      const entries = items(evaluation[key]).map(record);
      if (!entries.length) continue;
      addSection(doc, title, accent);
      for (const entry of entries) {
        addParagraph(doc, `${printable(entry.title)}: ${printable(entry.detail)}`);
        const refs = items(entry.evidenceTurns).filter((turn): turn is number => typeof turn === "number");
        if (refs.length) addParagraph(doc, `Evidence from candidate turn${refs.length === 1 ? "" : "s"} ${refs.join(", ")}.`, { color: MUTED, size: 9 });
      }
    }

    const adaptive = record(evaluation.adaptiveProgress);
    const comparisons = items(adaptive.comparisons).map(record);
    if (comparisons.length) {
      addSection(doc, "Progress against past interviews", LAVENDER);
      addParagraph(doc, printable(adaptive.summary));
      for (const comparison of comparisons) {
        const oldScore = typeof comparison.previousScore === "number" ? `${Math.round(comparison.previousScore)}/100` : "Not assessed";
        const newScore = typeof comparison.currentScore === "number" ? `${Math.round(comparison.currentScore)}/100` : "Not assessed";
        addParagraph(doc, `${printable(comparison.competency)} · ${printable(comparison.status)} · previous ${oldScore} · current ${newScore}`);
        addParagraph(doc, printable(comparison.rationale), { indent: 12, color: MUTED, size: 9.5 });
        const refs = items(comparison.currentEvidenceTurns).filter((turn): turn is number => typeof turn === "number");
        for (const turnIndex of refs) {
          const turn = turnByIndex.get(turnIndex);
          if (turn?.role === "user") {
            const quote = turn.text.length > 360 ? `${turn.text.slice(0, 357).trimEnd()}…` : turn.text;
            addParagraph(doc, `Current evidence · candidate turn ${turnIndex}: “${quote}”`, { indent: 12, color: MUTED, size: 9.5 });
          }
        }
      }
      const limitations = items(adaptive.limitations).filter((item): item is string => typeof item === "string");
      if (limitations.length) {
        addParagraph(doc, "Comparison limitations", { size: 9.5 });
        limitations.forEach((item) => addBullet(doc, item, PEACH));
      }
    }

    const recommendations = record(evaluation.recommendations);
    const roadmap = items(recommendations.roadmap).map(record);
    if (roadmap.length) {
      addSection(doc, "Recommended next steps", LAVENDER);
      roadmap.forEach((item) => addBullet(doc, `${printable(item.skill)} (${printable(item.priority)}): ${printable(item.action)}`, LAVENDER));
    }
    for (const [title, key] of [["Practice questions", "practiceQuestions"], ["Preparation steps", "nextSteps"]] as const) {
      const values = items(recommendations[key]).filter((item): item is string => typeof item === "string");
      if (!values.length) continue;
      addSection(doc, title, PEACH);
      values.forEach((value) => addBullet(doc, value, PEACH));
    }
  });
}

export function buildLearningRoadmapPdf(roadmap: RecordValue): Promise<Buffer> {
  return createPdf((doc) => {
    addCover(doc, printable(roadmap.title, "Learning roadmap"), "Personal learning plan from your saved interview evidence");
    addSection(doc, "Plan overview", LIME);
    addParagraph(doc, printable(roadmap.summary, "A practical plan based on your interview assessment."));
    addLabelValue(doc, "Plan length", typeof roadmap.targetDurationWeeks === "number" ? `${roadmap.targetDurationWeeks} weeks` : "Flexible");
    addLabelValue(doc, "Weekly commitment", typeof roadmap.weeklyCommitmentMins === "number" ? `${roadmap.weeklyCommitmentMins} minutes` : "Set your pace");
    addLabelValue(doc, "Created", formatDate(roadmap.generatedAt ?? roadmap.createdAt));

    const goals = items(roadmap.goals).map(record);
    goals.forEach((goal, goalIndex) => {
      addSection(doc, `${String(goalIndex + 1).padStart(2, "0")} · ${printable(goal.title, printable(goal.skill, "Learning goal"))}`, goal.priority === "high" ? PEACH : goal.priority === "medium" ? LIME : LAVENDER);
      addLabelValue(doc, "Skill", goal.skill);
      addLabelValue(doc, "Priority", goal.priority);
      addParagraph(doc, printable(goal.rationale));
      if (goal.evidence) addParagraph(doc, `Interview evidence: ${printable(goal.evidence)}`, { color: MUTED, size: 9.5 });

      items(goal.steps).map(record).forEach((step, stepIndex) => {
        addSubheading(doc, `Step ${goalIndex + 1}.${stepIndex + 1} · ${printable(step.title)}`);
        addParagraph(doc, printable(step.description), { indent: 12 });
        if (typeof step.estimatedMinutes === "number") addParagraph(doc, `Estimated time: ${step.estimatedMinutes} minutes`, { indent: 12, color: MUTED, size: 9 });
        const topics = items(step.documentationTopics).filter((topic): topic is string => typeof topic === "string");
        if (topics.length) {
          addParagraph(doc, "Documentation topics", { indent: 12, size: 9.5 });
          topics.forEach((topic) => addBullet(doc, topic, LAVENDER));
        }
        const resources = items(step.resources).map(record);
        if (resources.length) {
          addParagraph(doc, "Learning resources · links open in your browser", { indent: 12, size: 9.5 });
          resources.forEach((resource) => addResourceLink(doc, resource));
        }
        doc.moveDown(0.4);
      });
    });
  });
}
