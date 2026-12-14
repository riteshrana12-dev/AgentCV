"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  AudioLines,
  ArrowRight,
  Bot,
  Check,
  Clock3,
  LoaderCircle,
  Mic,
  MicOff,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useInterviewAudio } from "@/hooks/useInterviewAudio";
import type { InterviewEvent } from "@/types/interview";
import { InterviewerAvatar } from "@/components/mock-interview/InterviewerAvatar";

const GENERAL_INTERVIEW_ERROR =
  "We couldn't continue this interview because a service became unavailable. You can find this session in Interview History and try again later.";

function getUserFacingInterviewError(detail: string) {
  const normalized = detail.toLowerCase();
  if (
    /unauthorized|no token|sign-in session|session expired/.test(normalized)
  ) {
    return "Your sign-in session has expired. Please sign in again before starting the interview.";
  }
  if (/microphone|permission|notallowederror|denied/.test(normalized)) {
    return "Allow microphone access in your browser settings, then try starting the interview again.";
  }
  if (
    /internal error|webrtc|sctp|ice=|dtls=|data channel|socket|provider|model|\bhttp\s*\d{3}\b/.test(
      normalized,
    )
  ) {
    return GENERAL_INTERVIEW_ERROR;
  }
  return detail;
}

function statusLabel(status: string) {
  if (status === "preparing") return "Getting ready";
  if (status === "listening") return "Your turn";
  if (status === "thinking") return "Preparing the next question";
  if (status === "speaking") return "Interviewer speaking";
  if (status === "Interview ended") return status;
  return status;
}

function joinTranscriptFragments(current: string, fragment: string) {
  const incoming = fragment.trim();
  if (!incoming) return current;
  if (!current.trim()) return incoming;

  const previousWords = current.trim().split(/\s+/);
  const nextWords = incoming.split(/\s+/);
  const maxOverlap = Math.min(12, previousWords.length, nextWords.length);
  let overlap = 0;

  for (let size = maxOverlap; size > 0; size--) {
    const previousTail = previousWords.slice(-size).join(" ").toLowerCase();
    const nextHead = nextWords.slice(0, size).join(" ").toLowerCase();
    if (previousTail === nextHead) {
      overlap = size;
      break;
    }
  }

  return [...previousWords, ...nextWords.slice(overlap)]
    .join(" ")
    .replace(/\s+([,.;?!:])/g, "$1")
    .trim();
}

export default function MockInterview() {
  const [connecting, setConnecting] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [candidateTranscript, setCandidateTranscript] = useState<string[]>([]);
  const [candidateDraft, setCandidateDraft] = useState("");
  const pendingCandidateTextRef = useRef("");
  const candidateTranscriptTimerRef = useRef<number | null>(null);
  const [agentTranscript, setAgentTranscript] = useState<string[]>([]);
  const [agentAudioPlaying, setAgentAudioPlaying] = useState(false);
  const [audioProcessing, setAudioProcessing] = useState<{
    echoCancellation: boolean | null;
    noiseSuppression: boolean | null;
    autoGainControl: boolean | null;
    server_denoising: boolean | null;
  }>({
    echoCancellation: null,
    noiseSuppression: null,
    autoGainControl: null,
    server_denoising: null,
  });
  const [status, setStatus] = useState("Ready to connect");
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [endReason, setEndReason] = useState<string | null>(null);
  const [welcomeCurtainVisible, setWelcomeCurtainVisible] = useState(false);
  const [welcomeCurtainClosing, setWelcomeCurtainClosing] = useState(false);
  const params = useParams();
  const sessionId = params.sessionId as string;

  const flushPendingCandidateTranscript = useCallback(() => {
    if (candidateTranscriptTimerRef.current !== null) {
      window.clearTimeout(candidateTranscriptTimerRef.current);
      candidateTranscriptTimerRef.current = null;
    }

    const text = pendingCandidateTextRef.current.trim();
    pendingCandidateTextRef.current = "";
    setCandidateDraft("");
    if (text) setCandidateTranscript((current) => [...current, text]);
  }, []);

  const queueCandidateTranscriptFragment = useCallback(
    (text: string) => {
      pendingCandidateTextRef.current = joinTranscriptFragments(
        pendingCandidateTextRef.current,
        text,
      );
      setCandidateDraft(pendingCandidateTextRef.current);

      if (candidateTranscriptTimerRef.current !== null) {
        window.clearTimeout(candidateTranscriptTimerRef.current);
      }
      candidateTranscriptTimerRef.current = window.setTimeout(
        flushPendingCandidateTranscript,
        4000,
      );
    },
    [flushPendingCandidateTranscript],
  );

  useEffect(() => {
    return () => {
      if (candidateTranscriptTimerRef.current !== null) {
        window.clearTimeout(candidateTranscriptTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const readySessionId = sessionStorage.getItem(
      "agentcv:interview-ready-session",
    );
    if (readySessionId !== sessionId) return;
    sessionStorage.removeItem("agentcv:interview-ready-session");
    const timer = window.setTimeout(
      () => toast.success("Your interview room is ready"),
      180,
    );
    return () => window.clearTimeout(timer);
  }, [sessionId]);

  useEffect(() => {
    setWelcomeCurtainVisible(true);
    setWelcomeCurtainClosing(false);

    let hideTimer: number | undefined;
    const closeTimer = window.setTimeout(() => {
      setWelcomeCurtainClosing(true);
      hideTimer = window.setTimeout(() => setWelcomeCurtainVisible(false), 720);
    }, 6000);

    return () => {
      window.clearTimeout(closeTimer);
      if (hideTimer !== undefined) window.clearTimeout(hideTimer);
    };
  }, [sessionId]);

  const handleEvent = useCallback((event: InterviewEvent) => {
    if (event.type === "audio_processing") {
      setAudioProcessing((current) => ({
        echoCancellation:
          event.echoCancellation !== undefined
            ? event.echoCancellation
            : current.echoCancellation,
        noiseSuppression:
          event.noiseSuppression !== undefined
            ? event.noiseSuppression
            : current.noiseSuppression,
        autoGainControl:
          event.autoGainControl !== undefined
            ? event.autoGainControl
            : current.autoGainControl,
        server_denoising:
          event.server_denoising !== undefined
            ? event.server_denoising
            : current.server_denoising,
      }));
    } else if (event.type === "agent_audio_activity") {
      setAgentAudioPlaying(event.playing);
    } else if (event.type === "transcript") {
      if (event.is_final) {
        queueCandidateTranscriptFragment(event.text);
      } else {
        setCandidateDraft(event.text);
      }
    } else if (event.type === "agent_text") {
      flushPendingCandidateTranscript();
      setError("");
      setAgentTranscript((current) => [...current, event.text]);
    } else if (event.type === "error") {
      flushPendingCandidateTranscript();
      setStatus("Interview issue");
      setError(getUserFacingInterviewError(event.detail));
    } else if (event.type === "transport_error") {
      setError(GENERAL_INTERVIEW_ERROR);
      setCapturing(false);
      setStatus("Disconnected");
    } else if (event.type === "ended") {
      flushPendingCandidateTranscript();
      setCapturing(false);
      setAgentAudioPlaying(false);
      setEndReason(event.reason ?? "completed");
      setStatus("Interview ended");
    } else if (event.type === "timer") {
      setRemainingSeconds(event.remaining_seconds);
      setDurationSeconds(event.duration_seconds);
    } else if (event.type === "state_change") {
      setStatus(event.state);
      if (event.state === "ended") {
        setCapturing(false);
        setAgentAudioPlaying(false);
        setStatus("Interview ended");
      }
    }
  }, [flushPendingCandidateTranscript, queueCandidateTranscriptFragment]);

  const interview = useInterviewAudio(handleEvent);
  const displayedStatus = agentAudioPlaying
    ? "speaking"
    : status === "speaking"
      ? "thinking"
      : status;
  const interviewerVisualState = displayedStatus === "speaking"
    ? "speaking"
    : displayedStatus === "listening"
      ? "listening"
      : displayedStatus === "thinking" || displayedStatus === "preparing"
        ? "thinking"
        : "idle";

  async function startInterview() {
    setConnecting(true);
    setError("");
    setStatus("Connecting");
    setCandidateTranscript([]);
    setCandidateDraft("");
    pendingCandidateTextRef.current = "";
    if (candidateTranscriptTimerRef.current !== null) {
      window.clearTimeout(candidateTranscriptTimerRef.current);
      candidateTranscriptTimerRef.current = null;
    }
    setAgentTranscript([]);
    setAgentAudioPlaying(false);
    setAudioProcessing({
      echoCancellation: null,
      noiseSuppression: null,
      autoGainControl: null,
      server_denoising: null,
    });
    setRemainingSeconds(null);
    setDurationSeconds(null);
    setEndReason(null);

    const apiBaseUrl =
      process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1";
    try {
      await interview.connect(apiBaseUrl, sessionId);
      await interview.startCapture();
      setCapturing(true);
    } catch (cause) {
      await interview.disconnect();
      setStatus("Disconnected");
      setError(
        getUserFacingInterviewError(
          cause instanceof Error
            ? cause.message
            : "Could not connect or start microphone capture.",
        ),
      );
    } finally {
      setConnecting(false);
    }
  }

  async function stopInterview() {
    setStatus("Finishing your answer");
    setEndReason("user_finished");
    setError("");
    try {
      await interview.stopCapture();
    } catch (cause) {
      setError(
        getUserFacingInterviewError(
          cause instanceof Error
            ? cause.message
            : "Could not finish transcription.",
        ),
      );
    } finally {
      await interview.disconnect();
      setCapturing(false);
      setAgentAudioPlaying(false);
      setStatus("Interview ended");
    }
  }

  const percentRemaining =
    remainingSeconds !== null && durationSeconds
      ? Math.max(0, Math.min(100, (remainingSeconds / durationSeconds) * 100))
      : 0;
  const formattedRemaining =
    remainingSeconds === null
      ? "--:--"
      : `${String(Math.floor(remainingSeconds / 60)).padStart(2, "0")}:${String(remainingSeconds % 60).padStart(2, "0")}`;

  if (status === "Interview ended") {
    const timeExpired = endReason === "duration_elapsed";
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center">
        <Card className="w-full overflow-hidden">
          <CardHeader className="items-center border-b bg-gradient-to-br from-primary/[0.08] to-card px-6 py-10 text-center">
            <div className="mb-3 flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Check className="size-8" />
            </div>
            <Badge variant="secondary" className="rounded-full">
              Interview complete
            </Badge>
            <CardTitle className="mt-3 text-2xl">You’re all done</CardTitle>
            <CardDescription className="mx-auto max-w-md text-center text-base">
              {timeExpired
                ? "Your interview time has ended. You can find this session in Interview History."
                : "Your interview has ended. You can find this session in Interview History."}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3 p-6">
            <Button size="lg" render={<Link href="/history?tab=interview" />}>
              Go to interview history <ArrowRight />
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              Review the transcript there and request an evaluation whenever
              you’re ready.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      {welcomeCurtainVisible && (
        <div
          role="status"
          aria-live="polite"
          className={`interview-welcome-curtain pointer-events-none fixed inset-x-0 top-0 z-50 border-b bg-background/95 text-foreground shadow-md backdrop-blur-sm ${welcomeCurtainClosing ? "interview-welcome-curtain-closing" : ""}`}
        >
          <div className="mx-auto flex max-w-4xl flex-col items-center px-6 py-9 text-center sm:px-10 sm:py-10">
            <p className="mb-1 text-xs font-semibold uppercase tracking-[0.24em] text-muted-foreground">
              Before you begin
            </p>
            <p className="max-w-2xl text-sm font-medium leading-relaxed sm:text-base">
              Settle into a quiet, comfortable space so you can hear each
              question clearly and focus on the conversation.
            </p>
          </div>
        </div>
      )}
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-2">
            <Badge variant="secondary" className="rounded-full">
              <AudioLines className="mr-1 size-3.5" /> Voice interview
            </Badge>
            <h1 className="text-3xl font-semibold tracking-tight">
              Mock interview room
            </h1>
            <p className="text-sm text-muted-foreground">
              Speak naturally. The microphone is muted while the interviewer
              speaks.
            </p>
          </div>
          <Badge
            variant={
              displayedStatus === "listening"
                ? "default"
                : displayedStatus === "speaking"
                  ? "secondary"
                  : "outline"
            }
            className="w-fit rounded-full px-3 py-1.5"
          >
            <span
              className={`mr-2 size-2 rounded-full ${interviewerVisualState === "speaking" ? "bg-emerald-400" : interviewerVisualState === "listening" ? "bg-sky-400" : interviewerVisualState === "thinking" ? "bg-amber-400" : "bg-muted-foreground/50"}`}
            />
            {statusLabel(displayedStatus)}
          </Badge>
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(280px,0.72fr)_minmax(0,1.28fr)]">
          <div className="space-y-5">
            <Card className="overflow-hidden">
              <CardHeader className="border-b bg-gradient-to-br from-primary/[0.08] to-card">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex size-12 items-center justify-center rounded-2xl transition-colors ${interviewerVisualState === "speaking" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                  >
                    <Bot className="size-6" />
                  </div>
                  <div>
                    <CardTitle className="text-lg">AI interviewer</CardTitle>
                    <CardDescription>{statusLabel(displayedStatus)}</CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5 p-5">
                <div className="flex min-h-64 flex-col items-center justify-center rounded-xl border bg-muted/20 px-5 py-3 text-center sm:min-h-80 lg:min-h-[22rem]">
                  <div className="flex w-full flex-col items-center gap-1">
                    <InterviewerAvatar state={interviewerVisualState} />
                    <p className="text-sm text-muted-foreground">
                      {interviewerVisualState === "speaking"
                        ? "Listen to the question"
                        : interviewerVisualState === "listening"
                          ? "Take your time and answer"
                          : interviewerVisualState === "thinking"
                            ? "Thinking of the next question"
                            : "The conversation will appear here"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-xl bg-muted/30 p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-full bg-background">
                      <Clock3 className="size-4 text-muted-foreground" />
                    </span>
                    <div>
                      <p className="text-xs text-muted-foreground">
                        Time remaining
                      </p>
                      <p className="font-mono text-xl font-semibold tabular-nums">
                        {formattedRemaining}
                      </p>
                    </div>
                  </div>
                  <Tooltip>
                    <TooltipTrigger aria-label="Interview timer information">
                      <Clock3 className="size-4 text-muted-foreground" />
                    </TooltipTrigger>
                    <TooltipContent>
                      The interview ends automatically when the timer reaches
                      zero.
                    </TooltipContent>
                  </Tooltip>
                </div>
                <Progress
                  value={percentRemaining}
                  aria-label="Interview time remaining"
                />
                <Separator />
                <div className="flex flex-col gap-3">
                  {!capturing ? (
                    <Button
                      size="lg"
                      className="w-full"
                      onClick={startInterview}
                      disabled={connecting || status === "Interview ended"}
                    >
                      {connecting ? (
                        <>
                          <LoaderCircle className="animate-spin" /> Connecting…
                        </>
                      ) : status === "Interview ended" ? (
                        <>
                          <Check /> Session finished
                        </>
                      ) : (
                        <>
                          <Mic /> Start interview
                        </>
                      )}
                    </Button>
                  ) : (
                    <AlertDialog>
                      <AlertDialogTrigger
                        render={
                          <Button
                            size="lg"
                            variant="destructive"
                            className="w-full"
                          >
                            <MicOff /> Finish interview
                          </Button>
                        }
                      />
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Finish this interview?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            We’ll send any final captured audio for
                            transcription and then close the session.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Keep going</AlertDialogCancel>
                          <AlertDialogAction onClick={stopInterview}>
                            Finish interview
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  )}
                  <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                    <ShieldCheck className="size-3.5" />
                    Browser AEC{" "}
                    {audioProcessing.echoCancellation === true
                      ? "on"
                      : audioProcessing.echoCancellation === false
                        ? "off"
                        : "unknown"}
                    {" · "}Browser noise suppression{" "}
                    {audioProcessing.noiseSuppression === true
                      ? "on"
                      : audioProcessing.noiseSuppression === false
                        ? "off"
                        : "unknown"}
                    {" · "}AI RNNoise{" "}
                    {audioProcessing.server_denoising === true
                      ? "on"
                      : audioProcessing.server_denoising === false
                        ? "off"
                        : "checking"}
                  </p>
                </div>
                {error && (
                  <Alert variant="destructive">
                    <AlertTitle>Interview issue</AlertTitle>
                    <AlertDescription>{error}</AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>

          </div>

          <Card className="min-h-[640px] overflow-hidden">
            <CardHeader className="border-b bg-muted/10">
              <CardTitle>Interview transcript</CardTitle>
              <CardDescription>
                Completed answers and questions will be added here as the
                conversation continues.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 sm:p-6">
              <Tabs defaultValue="candidate" className="gap-4">
                <TabsList className="grid w-full grid-cols-2 sm:w-fit">
                  <TabsTrigger value="candidate">
                    <UserRound className="mr-1.5 size-4" /> Your answers
                  </TabsTrigger>
                  <TabsTrigger value="agent">
                    <Bot className="mr-1.5 size-4" /> Questions
                  </TabsTrigger>
                </TabsList>
                <TabsContent value="candidate">
                  <ScrollArea className="h-[520px] rounded-xl border bg-muted/10 p-4">
                    <div className="space-y-4">
                      {candidateTranscript.map((entry, index) => (
                        <div
                          key={`candidate-${index}`}
                          className="flex items-start gap-3"
                        >
                          <Avatar className="mt-0.5">
                            <AvatarFallback>
                              <UserRound className="size-4" />
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border bg-background p-4 text-sm leading-6 shadow-sm">
                            {entry}
                          </div>
                        </div>
                      ))}
                      {candidateDraft && (
                        <div className="flex items-start gap-3">
                          <Avatar className="mt-0.5">
                            <AvatarFallback>
                              <UserRound className="size-4" />
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border border-primary/20 bg-primary/[0.04] p-4 text-sm leading-6">
                            <Badge variant="secondary" className="mb-2">
                              Live transcript
                            </Badge>
                            <p>{candidateDraft}</p>
                          </div>
                        </div>
                      )}
                      {!candidateTranscript.length && !candidateDraft && (
                        <div className="flex h-[440px] items-center justify-center text-center">
                          <div className="max-w-xs space-y-2">
                            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-background">
                              <Mic className="size-5 text-muted-foreground" />
                            </div>
                            <p className="font-medium">
                              Your answers will appear here
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Start the interview and speak when the interviewer
                              finishes asking a question.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </TabsContent>
                <TabsContent value="agent">
                  <ScrollArea className="h-[520px] rounded-xl border bg-muted/10 p-4">
                    <div className="space-y-4">
                      {agentTranscript.map((entry, index) => (
                        <div
                          key={`agent-${index}`}
                          className="flex items-start gap-3"
                        >
                          <Avatar className="mt-0.5">
                            <AvatarFallback>
                              <Bot className="size-4" />
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1 rounded-2xl rounded-tl-sm border bg-background p-4 text-sm leading-6 shadow-sm">
                            {entry}
                          </div>
                        </div>
                      ))}
                      {!agentTranscript.length && (
                        <div className="flex h-[440px] items-center justify-center text-center">
                          <div className="max-w-xs space-y-2">
                            <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-background">
                              <Bot className="size-5 text-muted-foreground" />
                            </div>
                            <p className="font-medium">No questions yet</p>
                            <p className="text-sm text-muted-foreground">
                              The interviewer’s questions will appear here.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
