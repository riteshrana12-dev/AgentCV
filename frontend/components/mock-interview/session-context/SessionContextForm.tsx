"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BriefcaseBusiness,
  Clock3,
  FileText,
  LoaderCircle,
  Mic2,
  ShieldCheck,
  Sparkles,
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { positionsList } from "./constants";
import { useInterviewContextStore } from "@/stores/interviewContextStore";

const interviewTypes = [
  {
    value: "technical",
    title: "Technical",
    description: "Core skills and problem solving",
  },
  {
    value: "behavioral",
    title: "Behavioral",
    description: "Experience and collaboration",
  },
  { value: "mixed", title: "Mixed", description: "A balanced interview" },
];

export default function SessionContextForm() {
  const router = useRouter();
  const store = useInterviewContextStore();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");

    if (
      !store.resume ||
      !store.companyName.trim() ||
      !store.position ||
      !store.interviewType ||
      !store.difficulty ||
      !store.jd.trim()
    ) {
      setErrorMessage(
        "Complete the required fields and attach your resume before continuing.",
      );
      return;
    }

    const formData = new FormData();
    formData.append("companyName", store.companyName.trim());
    formData.append("resume", store.resume);
    formData.append("jd", store.jd.trim());
    formData.append("position", store.position);
    formData.append("interviewType", store.interviewType);
    formData.append("difficulty", store.difficulty);
    formData.append("duration", String(store.duration));
    formData.append("focusAreas", store.focusAreas.trim());
    formData.append("githubUsername", store.githubUsername.trim());

    setSubmitting(true);
    try {
      const response = await api.post("/interview/mock-interview", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      const sessionId = response.data?.sessionId;
      if (!sessionId)
        throw new Error("The server did not return an interview session ID.");
      sessionStorage.setItem("agentcv:interview-ready-session", sessionId);
      router.push(`/mock-interview/interview/${sessionId}`);
    } catch (error) {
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

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="max-w-3xl space-y-3">
        <Badge variant="secondary" className="rounded-full">
          <Mic2 className="mr-1 size-3.5" /> Mock interview setup
        </Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Set up a practice interview
        </h1>
        <p className="text-muted-foreground">
          Share the role and experience you want to practice against. Your
          session will use voice and show the conversation transcript.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]"
      >
        <Card>
          <CardHeader className="border-b bg-muted/20">
            <CardTitle className="flex items-center gap-2">
              <BriefcaseBusiness className="size-5 text-primary" /> Role context
            </CardTitle>
            <CardDescription>
              Tell the interviewer what this role requires.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 p-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="company">Company</Label>
                <Input
                  id="company"
                  value={store.companyName}
                  onChange={(event) => store.setCompanyName(event.target.value)}
                  placeholder="e.g. Northstar Labs"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Position</Label>
                <Combobox
                  items={positionsList}
                  value={store.position || null}
                  onValueChange={(value) =>
                    store.setPosition(typeof value === "string" ? value : "")
                  }
                >
                  <ComboboxInput
                    placeholder="Search job titles…"
                    className="w-full"
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>No matching job title.</ComboboxEmpty>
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
            </div>

            <div className="space-y-2">
              <Label htmlFor="interview-resume">Resume</Label>
              <div className="flex flex-col gap-3 rounded-xl border border-dashed bg-muted/20 p-4 sm:flex-row sm:items-center">
                <FileText className="size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {store.resume?.name ?? "Attach your resume"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    PDF or Word document
                  </p>
                </div>
                <Input
                  id="interview-resume"
                  type="file"
                  accept=".pdf,.doc,.docx"
                  className="h-auto max-w-full border-0 bg-transparent p-0 shadow-none file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground sm:max-w-[230px]"
                  onChange={(event) =>
                    store.setResume(event.target.files?.[0] ?? null)
                  }
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="interview-jd">Job description</Label>
              <Textarea
                id="interview-jd"
                value={store.jd}
                onChange={(event) => store.setJd(event.target.value)}
                placeholder="Paste the role responsibilities and qualifications…"
                className="min-h-36 leading-6"
                required
              />
              <p className="text-xs text-muted-foreground">
                The interviewer uses this to keep questions focused on the role.
              </p>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Interview style</Label>
                <RadioGroup
                  value={store.interviewType}
                  onValueChange={(value) =>
                    store.setInterviewType(String(value))
                  }
                  className="grid gap-2"
                >
                  {interviewTypes.map((item) => (
                    <Label
                      key={item.value}
                      htmlFor={`type-${item.value}`}
                      className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-muted/50 has-[[data-checked]]:border-primary/40 has-[[data-checked]]:bg-primary/[0.04]"
                    >
                      <RadioGroupItem
                        id={`type-${item.value}`}
                        value={item.value}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="block text-sm font-medium">
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                          {item.description}
                        </span>
                      </span>
                    </Label>
                  ))}
                </RadioGroup>
              </div>
              <div className="space-y-2">
                <Label htmlFor="difficulty">Difficulty</Label>
                <Select
                  value={store.difficulty}
                  onValueChange={(value) => store.setDifficulty(value ?? "mid")}
                >
                  <SelectTrigger id="difficulty" className="w-full">
                    <SelectValue placeholder="Choose a level" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="intern">Intern Role</SelectItem>
                    <SelectItem value="junior">
                      Junior · early career
                    </SelectItem>
                    <SelectItem value="mid">Mid-level · independent</SelectItem>
                    <SelectItem value="senior">Senior · advanced</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Questions adapt to the level you choose.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label>Interview length</Label>
                <Badge variant="outline">
                  <Clock3 className="mr-1 size-3.5" /> {store.duration} minutes
                </Badge>
              </div>
              <Slider
                value={[store.duration]}
                min={10}
                max={25}
                step={5}
                onValueChange={(value) =>
                  store.setDuration(
                    Array.isArray(value) ? value[0] : Number(value),
                  )
                }
                aria-label="Interview duration in minutes"
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>10 min</span>
                <span>25 min</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="focus-areas">
                Focus areas{" "}
                <span className="font-normal text-muted-foreground">
                  · optional
                </span>
              </Label>
              <Input
                id="focus-areas"
                value={store.focusAreas}
                onChange={(event) => store.setFocusAreas(event.target.value)}
                placeholder="e.g. React, API design, leadership"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="github-username">GitHub username</Label>
                <Tooltip>
                  <TooltipTrigger aria-label="About GitHub username">
                    ⓘ
                  </TooltipTrigger>
                  <TooltipContent>
                    Optional. Public repositories can add project evidence to
                    your recommendations.
                  </TooltipContent>
                </Tooltip>
                <span className="text-xs text-muted-foreground">Optional</span>
              </div>
              <Input
                id="github-username"
                value={store.githubUsername}
                onChange={(event) =>
                  store.setGitHubUsername(event.target.value)
                }
                placeholder="e.g. octocat"
                autoComplete="off"
                disabled={submitting}
              />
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
              className="w-full"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <LoaderCircle className="animate-spin" /> Preparing your room…
                </>
              ) : (
                <>
                  Create interview room <ArrowRight />
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        <aside className="space-y-4 lg:sticky lg:top-24">
          <Card className="bg-gradient-to-br from-primary/[0.08] to-card">
            <CardHeader>
              <Badge variant="outline" className="w-fit rounded-full">
                <Sparkles className="mr-1 size-3.5" /> Personalized practice
              </Badge>
              <CardTitle className="pt-2 text-xl">
                Your interviewer gets the context first
              </CardTitle>
              <CardDescription>
                Use the resume and job description you’d bring to a real
                interview.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-background font-semibold text-primary">
                  1
                </span>
                <p className="leading-6 text-muted-foreground">
                  The agent opens with a role-specific question.
                </p>
              </div>
              <div className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-background font-semibold text-primary">
                  2
                </span>
                <p className="leading-6 text-muted-foreground">
                  Answer naturally; your transcript appears as the turn is
                  processed.
                </p>
              </div>
              <div className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-background font-semibold text-primary">
                  3
                </span>
                <p className="leading-6 text-muted-foreground">
                  The session ends automatically when its timer runs out.
                </p>
              </div>
            </CardContent>
          </Card>
          <Alert>
            <ShieldCheck />
            <AlertTitle>Your answer is yours</AlertTitle>
            <AlertDescription>
              This is practice feedback. Use your own judgment when applying it
              to an interview.
            </AlertDescription>
          </Alert>
        </aside>
      </form>
    </div>
  );
}
