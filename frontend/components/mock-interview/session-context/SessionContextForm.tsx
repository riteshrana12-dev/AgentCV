"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  BrainCircuit,
  Check,
  Clock3,
  Code2,
  FileText,
  HeartHandshake,
  Layers3,
  LoaderCircle,
  Mic2,
  ShieldCheck,
  Sparkles,
  UsersRound,
  GitBranch,
} from "lucide-react";
import api from "@/config/api";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { positionsList } from "./constants";
import PreviousInterviewContext from "./PreviousInterviewContext";
import { useInterviewContextStore } from "@/stores/interviewContextStore";
import { useGitHubConnection } from "@/hooks/useGitHubConnection";

const interviewTypes = [
  {
    value: "technical",
    title: "Technical",
    description: "Core skills, debugging, and problem solving",
    icon: Code2,
    tone: "lavender",
  },
  {
    value: "behavioral",
    title: "Behavioral",
    description: "Experience, collaboration, and decisions",
    icon: HeartHandshake,
    tone: "peach",
  },
  {
    value: "mixed",
    title: "Mixed",
    description: "A balanced role-specific conversation",
    icon: Layers3,
    tone: "lime",
  },
] as const;
const levels = [
  { value: "intern", title: "Intern", note: "Fundamentals and learning" },
  { value: "junior", title: "Junior", note: "Core skills and ownership" },
  { value: "mid", title: "Mid-level", note: "Independent decisions" },
  { value: "senior", title: "Senior", note: "Depth and technical leadership" },
] as const;
const durations = [10, 15, 20] as const;

export default function SessionContextForm() {
  const router = useRouter();
  const store = useInterviewContextStore();
  const github = useGitHubConnection();
  const reduceMotion = useReducedMotion();
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [includeGitHubContext, setIncludeGitHubContext] = useState(false);
  const githubContextAvailable = store.duration === 15 || store.duration === 20;
  const selectedFocus = store.focusAreas
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const contextCount =
    Number(Boolean(store.resume || store.reusedInterviewId)) +
    Number(Boolean(store.jd.trim())) +
    Number(Boolean(includeGitHubContext && github.connected && githubContextAvailable));

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    setErrorMessage("");
    if (
      (!store.resume && !store.reusedInterviewId) ||
      !store.companyName.trim() ||
      !store.position ||
      !store.interviewType ||
      !store.difficulty ||
      !store.jd.trim()
    ) {
      setErrorMessage(
        store.reusedInterviewId
          ? "Complete the required fields before continuing."
          : "Complete the required fields and attach your resume before continuing.",
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const response = store.reusedInterviewId
        ? await api.post("/interview/mock-interview/reuse-context", {
            sourceInterviewId: store.reusedInterviewId,
            companyName: store.companyName.trim(),
            jd: store.jd.trim(),
            position: store.position,
            interviewType: store.interviewType,
            difficulty: store.difficulty,
            duration: store.duration,
            focusAreas: store.focusAreas.trim(),
            githubUsername: includeGitHubContext && github.connected && githubContextAvailable ? github.username ?? "" : "",
          })
        : await createUploadedResumeInterview();
      const sessionId = response.data?.sessionId;
      if (!sessionId)
        throw new Error("The server did not return an interview session ID.");
      sessionStorage.setItem("agentcv:interview-ready-session", sessionId);
      router.push(`/mock-interview/interview/${sessionId}`);
    } catch (error) {
      submittingRef.current = false;
      setSubmitting(false);
      const responseError = error as {
        response?: { data?: { message?: string; error?: string } };
      };
      setErrorMessage(
        responseError.response?.data?.message ??
          responseError.response?.data?.error ??
          (error instanceof Error
            ? error.message
            : "Unable to create the interview session."),
      );
    }
  }

  async function createUploadedResumeInterview() {
    const formData = new FormData();
    formData.append("companyName", store.companyName.trim());
    if (store.resume) formData.append("resume", store.resume);
    formData.append("jd", store.jd.trim());
    formData.append("position", store.position);
    formData.append("interviewType", store.interviewType);
    formData.append("difficulty", store.difficulty);
    formData.append("duration", String(store.duration));
    formData.append("focusAreas", store.focusAreas.trim());
    formData.append(
      "githubUsername",
      includeGitHubContext && github.connected && githubContextAvailable
        ? github.username ?? ""
        : "",
    );
    return api.post("/interview/mock-interview", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  }

  const chooseFocus = (focus: string) => {
    const next = selectedFocus.some(
      (item) => item.toLowerCase() === focus.toLowerCase(),
    )
      ? selectedFocus.filter(
          (item) => item.toLowerCase() !== focus.toLowerCase(),
        )
      : [...selectedFocus, focus];
    store.setFocusAreas(next.join(", "));
  };

  return (
    <motion.main
      className="interview-setup-page"
      initial={reduceMotion ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduceMotion ? 0 : 0.42 }}
    >
      <header className="interview-setup-hero">
        <div>
          <Badge className="interview-setup-kicker">
            <Mic2 /> Voice practice studio
          </Badge>
          <h1>
            Your next interview
            <br />
            <span>starts here.</span>
          </h1>
          <p>
            Set the role, bring the right context, and practice a real
            conversation that adapts as you answer.
          </p>
        </div>
        <div className="interview-setup-hero-art" aria-hidden="true">
          <motion.div
            className="interview-setup-hero-orbit"
            animate={reduceMotion ? undefined : { rotate: 360 }}
            transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
          />
          <span>
            <BrainCircuit />
          </span>
          <i />
          <b />
        </div>
        <div className="interview-setup-progress">
          <span>01</span>
          <i />
          <span>Configure</span>
          <i />
          <span>02</span>
          <i />
          <span>Conversation</span>
        </div>
      </header>

      <form onSubmit={handleSubmit} className="interview-setup-grid">
        <div className="interview-setup-main">
          <Card className="interview-setup-card">
            <CardHeader className="interview-section-heading">
              <div className="interview-section-icon">
                <BriefcaseBusiness />
              </div>
              <div>
                <p className="interview-overline">01 / ROLE CONTEXT</p>
                <CardTitle>What are you preparing for?</CardTitle>
                <CardDescription>
                  Give your interviewer enough context to make each question
                  relevant.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="interview-context-fields">
              <div className="interview-field">
                <Label htmlFor="company">Company</Label>
                <Input
                  id="company"
                  value={store.companyName}
                  onChange={(event) => store.setCompanyName(event.target.value)}
                  placeholder="e.g. Northstar Labs"
                  required
                />
              </div>
              <div className="interview-field">
                <Label htmlFor="interview-position">Target role</Label>
                <Combobox
                  items={positionsList}
                  value={store.position || null}
                  inputValue={store.position}
                  onInputValueChange={(value) => store.setPosition(value)}
                  onValueChange={(value) =>
                    store.setPosition(typeof value === "string" ? value : "")
                  }
                >
                  <ComboboxInput
                    id="interview-position"
                    placeholder="Type or search any job title..."
                    className="w-full"
                    required
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>
                      No suggested title. Your custom role will be used.
                    </ComboboxEmpty>
                    <ComboboxList>
                      {positionsList.map((item) => (
                        <ComboboxItem key={item} value={item}>
                          {item}
                        </ComboboxItem>
                      ))}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </div>
              <div className="interview-field interview-field-wide">
                <PreviousInterviewContext disabled={submitting} />
                {!store.reusedInterviewId && (
                  <div className="interview-file-drop">
                    <span className="interview-file-icon">
                      <FileText />
                    </span>
                    <span className="interview-file-copy">
                      <strong>
                        {store.resume?.name ??
                          "Add the resume you want to practice with"}
                      </strong>
                      <small>PDF or Word document · used for this session</small>
                    </span>
                    <Input
                      id="interview-resume"
                      type="file"
                      accept=".pdf,.doc,.docx"
                      className="interview-file-input"
                      onChange={(event) =>
                        store.setResume(event.target.files?.[0] ?? null)
                      }
                      required
                    />
                  </div>
                )}
              </div>
              <div className="interview-field interview-field-wide">
                <div className="interview-label-row">
                  <Label htmlFor="interview-jd">Job description</Label>
                  <span>Role-specific context</span>
                </div>
                <Textarea
                  id="interview-jd"
                  value={store.jd}
                  onChange={(event) => store.setJd(event.target.value)}
                  placeholder="Paste the role responsibilities and qualifications..."
                  className="interview-jd-input"
                  required
                />
                <small className="interview-help">
                  Your interviewer uses this to ground questions in the actual
                  role.
                </small>
              </div>
              {githubContextAvailable && (
                <div className="interview-field interview-field-wide">
                  <div className="interview-label-row">
                    <Label htmlFor="interview-include-github">GitHub project context</Label>
                    <span>Optional · 15 or 20 min</span>
                  </div>
                  {github.connected ? (
                    <label className="interview-github-option" htmlFor="interview-include-github">
                      <input
                        id="interview-include-github"
                        type="checkbox"
                        checked={includeGitHubContext}
                        onChange={(event) => setIncludeGitHubContext(event.target.checked)}
                        disabled={submitting || github.isChecking}
                      />
                      <span>
                        <strong>Include projects from @{github.username}</strong>
                        <small>Relevant project context can guide follow-up questions.</small>
                      </span>
                    </label>
                  ) : (
                    <div className="interview-github-connect-note">
                      <small>Connect GitHub to optionally include project context.</small>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={github.connect}
                        disabled={github.isChecking}
                      >
                        <GitBranch />
                        {github.isChecking ? "Checking GitHub…" : "Connect GitHub"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="interview-setup-card">
            <CardHeader className="interview-section-heading">
              <div className="interview-section-icon interview-section-icon-lavender">
                <Sparkles />
              </div>
              <div>
                <p className="interview-overline">02 / INTERVIEW SHAPE</p>
                <CardTitle>Choose your conversation</CardTitle>
                <CardDescription>
                  These are the interview formats supported by AgentCV.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="interview-choice-content">
              <RadioGroup
                value={store.interviewType}
                onValueChange={(value) => store.setInterviewType(String(value))}
                aria-label="Interview type"
                className="interview-choice-grid"
              >
                {interviewTypes.map((item) => {
                  const Icon = item.icon;
                  const selected = store.interviewType === item.value;
                  const id = `interview-type-${item.value}`;
                  return (
                    <motion.label
                      key={item.value}
                      htmlFor={id}
                      className={`interview-type-choice tone-${item.tone}`}
                      data-selected={selected}
                      whileTap={reduceMotion ? undefined : { scale: 0.985 }}
                    >
                      <RadioGroupItem
                        id={id}
                        value={item.value}
                        className="interview-choice-radio"
                      />
                      <span className="interview-choice-icon">
                        <Icon />
                      </span>
                      <span className="interview-choice-copy">
                        <strong>{item.title}</strong>
                        <small>{item.description}</small>
                      </span>
                      <span className="interview-choice-check">
                        {selected && <Check />}
                      </span>
                    </motion.label>
                  );
                })}
              </RadioGroup>

              <div className="interview-option-section">
                <div className="interview-label-row">
                  <div>
                    <p className="interview-overline">DIFFICULTY</p>
                    <strong>Set the level</strong>
                  </div>
                  <span>Questions adapt to this level</span>
                </div>
                <RadioGroup
                  value={store.difficulty}
                  onValueChange={(value) => store.setDifficulty(String(value))}
                  aria-label="Interview level"
                  className="interview-level-grid"
                >
                  {levels.map((item) => {
                    const id = `interview-level-${item.value}`;
                    return (
                      <Label
                        key={item.value}
                        htmlFor={id}
                        className="interview-level-choice"
                        data-selected={store.difficulty === item.value}
                      >
                        <RadioGroupItem
                          id={id}
                          value={item.value}
                          className="interview-level-radio"
                        />
                        <span>{item.title}</span>
                        <small>{item.note}</small>
                        {store.difficulty === item.value && <Check />}
                      </Label>
                    );
                  })}
                </RadioGroup>
              </div>

              <div className="interview-option-section">
                <div className="interview-label-row">
                  <div>
                    <p className="interview-overline">DURATION</p>
                    <strong>How long do you want to practice?</strong>
                  </div>
                  <span>
                    <Clock3 /> {store.duration} minutes
                  </span>
                </div>
                <RadioGroup
                  value={String(store.duration)}
                  onValueChange={(value) => store.setDuration(Number(value))}
                  aria-label="Interview duration"
                  className="interview-duration-grid"
                >
                  {durations.map((duration) => {
                    const id = `interview-duration-${duration}`;
                    return (
                      <Label
                        key={duration}
                        htmlFor={id}
                        data-selected={store.duration === duration}
                      >
                        <RadioGroupItem
                          id={id}
                          value={String(duration)}
                          className="interview-duration-radio"
                        />
                        <strong>{duration}</strong>
                        <span>min</span>
                        {store.duration === duration && <Check />}
                      </Label>
                    );
                  })}
                </RadioGroup>
              </div>

              <div className="interview-option-section">
                <div className="interview-label-row">
                  <div>
                    <p className="interview-overline">FOCUS AREAS</p>
                    <strong>Anything you want to emphasize?</strong>
                  </div>
                  <span>Optional</span>
                </div>
                <div className="interview-focus-chips">
                  {[
                    "React",
                    "API design",
                    "System design",
                    "Communication",
                    "Leadership",
                  ].map((focus) => (
                    <button
                      key={focus}
                      type="button"
                      onClick={() => chooseFocus(focus)}
                      data-selected={selectedFocus.some(
                        (item) => item.toLowerCase() === focus.toLowerCase(),
                      )}
                    >
                      {focus}
                    </button>
                  ))}
                </div>
                <Input
                  aria-label="Custom focus areas"
                  value={store.focusAreas}
                  onChange={(event) => store.setFocusAreas(event.target.value)}
                  placeholder="Add another focus area, separated by commas"
                />
              </div>
            </CardContent>
          </Card>
        </div>

        <aside className="interview-setup-summary-wrap">
          <Card className="interview-setup-summary">
            <CardHeader>
              <Badge className="interview-summary-badge">
                <UsersRound /> YOUR SESSION
              </Badge>
              <CardTitle>Interview brief</CardTitle>
              <CardDescription>
                A quick look at the practice session you’re building.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="interview-summary-role">
                <span>ROLE</span>
                <strong>{store.position || "Choose a position"}</strong>
                <small>{store.companyName || "Company name"}</small>
              </div>
              <div className="interview-summary-grid">
                <div>
                  <span>FORMAT</span>
                  <strong>
                    {interviewTypes.find(
                      (item) => item.value === store.interviewType,
                    )?.title ?? "Not selected"}
                  </strong>
                </div>
                <div>
                  <span>LEVEL</span>
                  <strong>
                    {levels.find((item) => item.value === store.difficulty)
                      ?.title ?? "Not selected"}
                  </strong>
                </div>
                <div>
                  <span>LENGTH</span>
                  <strong>{store.duration} minutes</strong>
                </div>
                <div>
                  <span>CONTEXT</span>
                  <strong>
                    {contextCount} source{contextCount === 1 ? "" : "s"}
                  </strong>
                </div>
              </div>
              {selectedFocus.length > 0 && (
                <div className="interview-summary-focus">
                  <span>FOCUS</span>
                  <div>
                    {selectedFocus.map((focus) => (
                      <Badge key={focus} variant="outline">
                        {focus}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
              <div className="interview-summary-flow">
                <div>
                  <span>01</span>
                  <p>
                    <b>Context-aware opening</b>
                    <small>
                      Questions start from your role and background.
                    </small>
                  </p>
                </div>
                <div>
                  <span>02</span>
                  <p>
                    <b>Adaptive conversation</b>
                    <small>Follow-ups respond to what you say.</small>
                  </p>
                </div>
                <div>
                  <span>03</span>
                  <p>
                    <b>Review when ready</b>
                    <small>
                      Transcript stays available in Interview History.
                    </small>
                  </p>
                </div>
              </div>
              {errorMessage && (
                <Alert variant="destructive">
                  <AlertTitle>Could not create the session</AlertTitle>
                  <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
              )}
              <Button
                type="submit"
                size="lg"
                className="interview-prepare-button"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <LoaderCircle className="animate-spin" /> Preparing your
                    room...
                  </>
                ) : (
                  <>
                    Prepare my interview <ArrowRight />
                  </>
                )}
              </Button>
              <p className="interview-setup-privacy">
                <ShieldCheck /> Your resume and job description are used as
                context for this session.
              </p>
            </CardContent>
          </Card>
          <div className="interview-setup-note">
            <BadgeCheck />
            <span>
              <b>Built for a real conversation</b>
              <small>
                Speak naturally. The interviewer can follow up on your answer
                and you can interrupt it.
              </small>
            </span>
          </div>
        </aside>
      </form>
    </motion.main>
  );
}
