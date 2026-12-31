"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  AudioLines,
  Check,
  Clock3,
  LoaderCircle,
  Mic,
  MicOff,
  PanelRightClose,
  PanelRightOpen,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { DeviceReadinessPanel } from "@/components/mock-interview/DeviceReadinessPanel";
import {
  AIInterviewerOrb,
  type InterviewerOrbState,
} from "@/components/mock-interview/AIInterviewerOrb";
import { useInterviewAudio } from "@/hooks/useInterviewAudio";
import api from "@/config/api";
import type { InterviewEvent } from "@/types/interview";

const GENERAL_INTERVIEW_ERROR =
  "The interview connection ended unexpectedly. You can find this session in Interview History.";

type TranscriptEntry = {
  id: number;
  speaker: "candidate" | "agent";
  text: string;
  partial?: boolean;
};
type SessionSummary = {
  id: string;
  companyName?: string | null;
  position?: string | null;
  difficulty?: string | null;
  interviewType?: string | null;
  duration?: number | null;
  status?: string | null;
  startedAt?: string | null;
  evaluation?: { status?: string | null } | null;
  turns?: Array<{
    idx: number;
    role: "user" | "agent";
    text: string;
    wasInterrupted?: boolean;
  }>;
};
type TransportState = "disconnected" | "connecting" | "connected" | "failed";
type InterviewState =
  | "ready"
  | "preparing"
  | "listening"
  | "thinking"
  | "speaking"
  | "ending"
  | "completed";

function getUserFacingInterviewError(detail: string) {
  const normalized = detail.toLowerCase();
  if (/unauthorized|no token|sign-in session|session expired/.test(normalized))
    return "Your sign-in session has expired. Please sign in again before starting the interview.";
  if (/microphone|permission|notallowederror|denied/.test(normalized))
    return "Allow microphone access in your browser settings, then try starting the interview again.";
  if (
    /internal error|webrtc|sctp|ice=|dtls=|data channel|socket|provider|model|http\s*\d{3}/.test(
      normalized,
    )
  )
    return GENERAL_INTERVIEW_ERROR;
  return detail;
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
    if (
      previousWords.slice(-size).join(" ").toLowerCase() ===
      nextWords.slice(0, size).join(" ").toLowerCase()
    ) {
      overlap = size;
      break;
    }
  }
  return [...previousWords, ...nextWords.slice(overlap)]
    .join(" ")
    .replace(/\s+([,.;?!:])/g, "$1")
    .trim();
}

function formatClock(seconds: number | null) {
  if (seconds === null) return "--:--";
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

function transcriptTimeLabel(role: TranscriptEntry["speaker"]) {
  return role === "agent" ? "AI interviewer" : "You";
}

export default function MockInterview() {
  const params = useParams();
  const sessionId = params.sessionId as string;
  const reduceMotion = useReducedMotion();
  const [interviewState, setInterviewState] = useState<InterviewState>("ready");
  const [transportState, setTransportState] =
    useState<TransportState>("disconnected");
  const [capturing, setCapturing] = useState(false);
  const [pipelineReady, setPipelineReady] = useState(false);
  const [speakerTested, setSpeakerTested] = useState(false);
  const [muted, setMuted] = useState(false);
  const [transcriptVisible, setTranscriptVisible] = useState(true);
  const [nearTranscriptEnd, setNearTranscriptEnd] = useState(true);
  const [transcriptEntries, setTranscriptEntries] = useState<TranscriptEntry[]>(
    [],
  );
  const transcriptId = useRef(0);
  const [candidateDraft, setCandidateDraft] = useState("");
  const candidateDraftRef = useRef("");
  const [agentAudioPlaying, setAgentAudioPlaying] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [durationSeconds, setDurationSeconds] = useState<number | null>(null);
  const [session, setSession] = useState<SessionSummary | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [error, setError] = useState("");
  const [endReason, setEndReason] = useState<string | null>(null);
  const [deviceStream, setDeviceStream] = useState<MediaStream | null>(null);
  const micAmplitudeReaderRef = useRef<() => number>(() => 0);
  const transcriptViewportRef = useRef<HTMLDivElement>(null);
  const interruptedTimerRef = useRef<number | null>(null);
  const [interrupted, setInterrupted] = useState(false);
  const [welcomeCurtainVisible, setWelcomeCurtainVisible] = useState(true);
  const [welcomeCurtainClosing, setWelcomeCurtainClosing] = useState(false);
  const pipelineReadyRef = useRef(false);
  const transportAttemptRef = useRef(0);
  const onAmplitudeReader = useCallback((reader: () => number) => {
    micAmplitudeReaderRef.current = reader;
  }, []);
  const onSpeakerTestChange = useCallback(
    (tested: boolean) => setSpeakerTested(tested),
    [],
  );
  const getInputAmplitude = useCallback(
    () => micAmplitudeReaderRef.current(),
    [],
  );

  const commitCandidateTurn = useCallback((text: string) => {
    const completedText = text.trim();
    candidateDraftRef.current = "";
    setCandidateDraft("");
    if (completedText)
      setTranscriptEntries((current) => [
        ...current,
        {
          id: ++transcriptId.current,
          speaker: "candidate",
          text: completedText,
        },
      ]);
  }, []);

  const handleEvent = useCallback(
    (event: InterviewEvent) => {
      if (event.type === "interview_ready") {
        pipelineReadyRef.current = true;
        setPipelineReady(true);
        setInterviewState("ready");
      } else if (event.type === "agent_audio_activity") {
        setAgentAudioPlaying(event.playing);
      } else if (event.type === "transcript") {
        if (event.is_final) commitCandidateTurn(event.text);
        else {
          candidateDraftRef.current = joinTranscriptFragments(
            candidateDraftRef.current,
            event.text,
          );
          setCandidateDraft(candidateDraftRef.current);
        }
      } else if (event.type === "agent_text") {
        setError("");
        setTranscriptEntries((current) => [
          ...current,
          { id: ++transcriptId.current, speaker: "agent", text: event.text },
        ]);
      } else if (event.type === "barge_in") {
        setInterrupted(true);
        setInterviewState("listening");
        if (interruptedTimerRef.current !== null)
          window.clearTimeout(interruptedTimerRef.current);
        interruptedTimerRef.current = window.setTimeout(
          () => setInterrupted(false),
          900,
        );
      } else if (event.type === "error") {
        console.error("[Interview] AI service error event", {
          sessionId,
          detail: event.detail,
        });
        setError(getUserFacingInterviewError(event.detail));
      } else if (event.type === "transport_error") {
        console.error("[Interview] Transport error event", {
          sessionId,
          detail: event.detail,
        });
        setError(GENERAL_INTERVIEW_ERROR);
        setTransportState("failed");
        setCapturing(false);
        setInterviewState("ready");
      } else if (event.type === "ended") {
        console.info("[Interview] Interview ended event received", {
          sessionId,
          reason: event.reason ?? "unspecified",
        });
        commitCandidateTurn(candidateDraftRef.current);
        setCapturing(false);
        setAgentAudioPlaying(false);
        setEndReason(event.reason ?? "completed");
        setInterviewState("completed");
        setTransportState("disconnected");
      } else if (event.type === "timer") {
        setRemainingSeconds(event.remaining_seconds);
        setDurationSeconds(event.duration_seconds);
      } else if (event.type === "state_change") {
        if (event.state === "ended") {
          setCapturing(false);
          setAgentAudioPlaying(false);
          setInterviewState("completed");
          setTransportState("disconnected");
        } else {
        if (event.state === "thinking") {
          setSession((current) =>
            current && current.status === "created"
              ? { ...current, status: "in_progress" }
              : current,
          );
        }
          setInterviewState(event.state);
        }
      }
    },
    [commitCandidateTurn, sessionId],
  );

  const {
    connect: connectInterview,
    startCapture,
    beginInterview,
    preparePlayback,
    stopCapture,
    disconnect: disconnectInterview,
    setMuted: setInterviewMuted,
    getOutputAmplitude,
  } = useInterviewAudio(handleEvent);

  const connectTransport = useCallback(
    async (stream: MediaStream) => {
      const attempt = ++transportAttemptRef.current;
      console.info("[Interview] Transport attempt started", {
        sessionId,
        attempt,
        streamActive: stream.active,
        audioTrackCount: stream.getAudioTracks().length,
      });
      pipelineReadyRef.current = false;
      setPipelineReady(false);
      setInterviewState("preparing");
      setTransportState("connecting");
      setError("");
      const apiBaseUrl =
        process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001/api/v1";

      try {
        // GitHub enrichment is started when the session is created. Wait here so
        // its network calls do not sit between WebSocket startup and the first question.
      const preparationDeadline = Date.now() + 30_000;
      let githubContextReady = false;
      let previousContextStatus = "";
        while (Date.now() < preparationDeadline) {
          if (attempt !== transportAttemptRef.current) return;
        const response = await api.get(
          `/interview/${encodeURIComponent(sessionId)}/github-context-status`,
          { timeout: 3_000 },
        );
        const contextStatus = String(response.data?.status ?? "missing");
        if (contextStatus !== previousContextStatus) {
          console.info("[Interview] Prepared context status changed", {
            sessionId,
            attempt,
            status: contextStatus,
          });
          previousContextStatus = contextStatus;
        }
        if (contextStatus !== "preparing") {
          githubContextReady = true;
          break;
        }
          await new Promise((resolve) => window.setTimeout(resolve, 400));
        }
        if (attempt !== transportAttemptRef.current) return;
      if (!githubContextReady) {
        throw new Error(
          "Your project context is still being prepared. Keep this page open and retry the connection in a moment.",
        );
      }

        await disconnectInterview();
        if (attempt !== transportAttemptRef.current) return;
        console.info("[Interview] Opening WebRTC transport", {
          sessionId,
          attempt,
          contextReady: githubContextReady,
        });
        await connectInterview(apiBaseUrl, sessionId, stream);
        if (attempt === transportAttemptRef.current) {
          setTransportState("connected");
          console.info("[Interview] WebRTC transport connected", {
            sessionId,
            attempt,
          });
        }
      } catch (cause) {
        if (attempt !== transportAttemptRef.current) return;
        console.error("[Interview] Transport attempt failed", {
          sessionId,
          attempt,
          errorName: cause instanceof Error ? cause.name : "UnknownError",
          error: cause instanceof Error ? cause.message : String(cause),
        });
        setTransportState("failed");
        setInterviewState("ready");
        setError(
          getUserFacingInterviewError(
            cause instanceof Error
              ? cause.message
              : "Could not connect to the interview service.",
          ),
        );
      }
    },
    [connectInterview, disconnectInterview, sessionId],
  );

  const onStreamChange = useCallback(
    (stream: MediaStream | null) => {
      setDeviceStream(stream);
      if (!stream) {
        console.info("[Interview] Microphone stream became unavailable", {
          sessionId,
        });
        transportAttemptRef.current += 1;
        pipelineReadyRef.current = false;
        setPipelineReady(false);
        setTransportState("disconnected");
        void disconnectInterview();
        return;
      }
      if (stream.active) void connectTransport(stream);
    },
    [connectTransport, disconnectInterview, sessionId],
  );

  const displayedState = agentAudioPlaying
    ? "speaking"
    : interviewState === "speaking"
      ? "thinking"
      : interviewState;
  const orbState: InterviewerOrbState =
    transportState === "connecting"
      ? "reconnecting"
      : displayedState === "ending" || displayedState === "preparing"
        ? "thinking"
        : displayedState === "ready"
          ? "idle"
          : displayedState === "completed"
            ? "completed"
            : interrupted
              ? "interrupted"
              : displayedState;
  const displayStatus =
    orbState === "idle"
      ? "Ready when you are"
      : orbState === "listening"
        ? "Listening"
        : orbState === "thinking"
          ? "Thinking"
          : orbState === "speaking"
            ? "Speaking"
            : orbState === "reconnecting"
              ? "Connecting"
              : orbState === "interrupted"
                ? "Your turn"
                : "Complete";

  useEffect(() => {
    let active = true;
    void api
      .get(`/interview/history/${encodeURIComponent(sessionId)}`)
      .then((response) => {
        if (!active) return;
        const data = response.data?.data as SessionSummary | undefined;
        if (data) {
          setSession(data);
          if (data.duration) setDurationSeconds(data.duration * 60);
          if (data.turns?.length) {
            const turns = data.turns.map((turn) => ({
              id: turn.idx,
              speaker:
                turn.role === "agent"
                  ? ("agent" as const)
                  : ("candidate" as const),
              text: turn.text,
            }));
            setTranscriptEntries(turns);
            transcriptId.current = Math.max(...turns.map((turn) => turn.id));
            setNearTranscriptEnd(true);
          }
        }
      })
      .catch(() => {
        if (active)
          setError(
            "Could not load this interview's session details. You can still connect to the room.",
          );
      })
      .finally(() => {
        if (active) setSessionLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);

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

  useEffect(() => {
    const viewport = transcriptViewportRef.current;
    if (!viewport || !nearTranscriptEnd) return;
    viewport.scrollTo({
      top: viewport.scrollHeight,
      behavior: reduceMotion ? "instant" : "smooth",
    });
  }, [
    transcriptEntries.length,
    candidateDraft,
    nearTranscriptEnd,
    reduceMotion,
  ]);

  useEffect(
    () => () => {
      if (interruptedTimerRef.current !== null)
        window.clearTimeout(interruptedTimerRef.current);
    },
    [],
  );

  async function startInterview() {
    if (
      !sessionLoaded ||
      !session ||
      transportState !== "connected" ||
      !pipelineReady ||
      !speakerTested ||
      !deviceStream?.active ||
      capturing
    )
      return;
    console.info("[Interview] Start requested", {
      sessionId,
      transportState,
      pipelineReady,
      speakerTested,
      streamActive: deviceStream?.active ?? false,
      sessionStatus: session.status,
    });
    setError("");
    setInterviewState("preparing");
    if (session.status === "created") {
      setTranscriptEntries([]);
      transcriptId.current = 0;
      setCandidateDraft("");
      candidateDraftRef.current = "";
    }
    setAgentAudioPlaying(false);
    setRemainingSeconds(null);
    setEndReason(null);

    try {
      await preparePlayback();
      await startCapture();
      beginInterview();
      setCapturing(true);
      setMuted(false);
    } catch (cause) {
      await disconnectInterview();
      setTransportState("failed");
      setPipelineReady(false);
      pipelineReadyRef.current = false;
      setInterviewState("ready");
      setError(
        getUserFacingInterviewError(
          cause instanceof Error
            ? cause.message
            : "Could not connect or start microphone capture.",
        ),
      );
    }
  }

  async function retryInterviewConnection() {
    if (!deviceStream?.active || transportState === "connecting" || capturing)
      return;
    await connectTransport(deviceStream);
  }

  async function stopInterview() {
    if (interviewState === "ending" || interviewState === "completed") return;
    setInterviewState("ending");
    setEndReason("user_finished");
    setError("");
    try {
      await stopCapture();
      setCapturing(false);
      setAgentAudioPlaying(false);
      setTransportState("disconnected");
      setInterviewState("completed");
    } catch (cause) {
      setError(
        getUserFacingInterviewError(
          cause instanceof Error
            ? cause.message
            : "Could not finish the interview cleanly.",
        ),
      );
      setInterviewState("completed");
    } finally {
      await disconnectInterview();
    }
  }

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setInterviewMuted(next);
  };

  const formattedRemaining = formatClock(remainingSeconds);
  const formattedElapsed =
    remainingSeconds !== null && durationSeconds !== null
      ? formatClock(Math.max(0, durationSeconds - remainingSeconds))
      : "--:--";
  const statusText =
    interviewState === "preparing"
      ? "Starting the conversation"
      : interviewState === "thinking"
        ? "Preparing the next question"
        : interviewState === "ending"
          ? "Finishing the interview"
          : displayStatus;

  if (interviewState === "completed") {
    const timeExpired = endReason === "duration_elapsed";
    const actualDuration =
      remainingSeconds !== null && durationSeconds !== null
        ? formatClock(Math.max(0, durationSeconds - remainingSeconds))
        : null;
    const evaluationStatus = session?.evaluation?.status;
    return (
      <main className="interview-room">
        <div className="interview-room-completion">
          <motion.section
            className="interview-room-completion-card"
            initial={reduceMotion ? false : { opacity: 0, y: 15, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.45 }}
          >
            <span>
              <Check />
            </span>
            <Badge>SESSION SAVED</Badge>
            <h1>Interview completed</h1>
            <p className="interview-room-completion-saved">
              Your interview is saved in Interview History.
            </p>
            <p>
              {timeExpired
                ? "Your configured practice time has ended."
                : "Your conversation has ended."}{" "}
              Review the transcript there and request an evaluation whenever
              you’re ready.
            </p>
            <div>
              {session?.position && (
                <Badge variant="outline">{session.position}</Badge>
              )}
              {session?.interviewType && (
                <Badge variant="outline">
                  {session.interviewType} interview
                </Badge>
              )}
              {actualDuration && (
                <Badge variant="outline">{actualDuration} elapsed</Badge>
              )}
              {evaluationStatus && (
                <Badge variant="outline">Evaluation {evaluationStatus}</Badge>
              )}
            </div>
            <Button render={<Link href="/history?tab=interview" />}>
              View interview history <ArrowLeft />
            </Button>
          </motion.section>
        </div>
      </main>
    );
  }

  return (
    <main className="interview-room">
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

      <header className="interview-room-header">
        <Link
          className="interview-room-brand"
          href="/dashboard"
          aria-label="AgentCV dashboard"
        >
          <AudioLines />
          <span>AgentCV</span>
        </Link>
        <div className="interview-room-title">
          <strong>{session?.position ?? "Voice interview"}</strong>
          <span>
            {[session?.companyName, session?.interviewType, session?.difficulty]
              .filter(Boolean)
              .join(" · ") || "Practice session"}
          </span>
        </div>
        <div className="interview-room-topmeta">
          <span
            className="interview-room-connection"
            data-connected={transportState === "connected" && pipelineReady}
          >
            <i />
            {transportState === "failed"
              ? "Connection issue"
              : transportState === "connecting"
                ? "Preparing"
                : transportState === "connected" && pipelineReady
                  ? "Ready to start"
                  : "Not connected"}
          </span>
          <span
            className="interview-room-timer"
            aria-label={`Time remaining ${formattedRemaining}`}
          >
            <Clock3 />
            {formattedRemaining}
          </span>
        </div>
      </header>

      <div className="interview-room-layout">
        <section className="interview-room-main" aria-label="Live interview">
          <p className="interview-room-overline">
            {session?.companyName || "AGENTCV PRACTICE ROOM"} <span>·</span>{" "}
            {session?.duration
              ? `${session.duration} MIN SESSION`
              : "VOICE INTERVIEW"}
          </p>
          <AIInterviewerOrb
            state={orbState}
            getOutputAmplitude={getOutputAmplitude}
            getInputAmplitude={getInputAmplitude}
          />
          <h1 className="interview-room-position">
            {session?.position ?? "Meet your interviewer."}
          </h1>
          <p
            className="interview-room-question"
            data-empty={
              transcriptEntries.filter((entry) => entry.speaker === "agent")
                .length === 0
            }
          >
            {transcriptEntries
              .filter((entry) => entry.speaker === "agent")
              .at(-1)?.text ??
              (transportState === "connecting"
                ? "Connecting you to the conversation..."
                : "Your first question will appear here when the interviewer begins speaking.")}
          </p>
          <div
            className="interview-room-state"
            data-state={interrupted ? "interrupted" : orbState}
          >
            <i />
            {interrupted ? "You can continue" : statusText}
          </div>

          <div className="device-readiness-shell" hidden={capturing}>
            <DeviceReadinessPanel
              onStreamChange={onStreamChange}
              onAmplitudeReader={onAmplitudeReader}
              onSpeakerTestChange={onSpeakerTestChange}
            />
            {transportState === "connecting" && (
              <div className="interview-connecting-note" role="status">
                <LoaderCircle className="animate-spin" />
                <span>
                  <b>Preparing your interviewer</b>
                  <small>
                    Your microphone and speaker checks can continue while the
                    connection warms up.
                  </small>
                </span>
              </div>
            )}
            {transportState === "connected" && !pipelineReady && (
              <div className="interview-connecting-note" role="status">
                <LoaderCircle className="animate-spin" />
                <span>
                  <b>Finishing interview setup</b>
                  <small>
                    The voice service is getting ready. Your session timer has
                    not started.
                  </small>
                </span>
              </div>
            )}
            {transportState === "connected" && pipelineReady && (
              <div className="interview-connecting-note" role="status">
                <Check />
                <span>
                  <b>Everything is ready</b>
                  <small>Your timer starts when you begin the interview.</small>
                </span>
              </div>
            )}
            {transportState === "failed" && (
              <Button
                type="button"
                variant="outline"
                className="device-start-button"
                disabled={!deviceStream?.active}
                onClick={() => void retryInterviewConnection()}
              >
                Retry interviewer connection <ArrowLeft />
              </Button>
            )}
            <Button
              size="lg"
              className="device-start-button"
              disabled={
                !sessionLoaded ||
                !session ||
                !["created", "in_progress"].includes(session.status ?? "") ||
                !deviceStream?.active ||
                !speakerTested ||
                !pipelineReady ||
                transportState !== "connected"
              }
              onClick={() => void startInterview()}
            >
              {transportState === "failed"
                ? "Connection issue"
                : !sessionLoaded
                  ? "Loading saved interview…"
                  : !session ||
                      !["created", "in_progress"].includes(session.status ?? "")
                    ? "Interview unavailable"
                    : !speakerTested
                      ? "Test microphone and speaker first"
                      : !pipelineReady
                        ? "Preparing interviewer…"
                        : session.status === "in_progress"
                          ? "Resume interview"
                          : "Start interview"}
              <AudioLines />
            </Button>
          </div>

          {capturing && (
            <div className="interview-room-controls">
              <Button
                type="button"
                variant="outline"
                aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                title={muted ? "Unmute microphone" : "Mute microphone"}
                data-active={muted}
                onClick={toggleMute}
              >
                {muted ? <MicOff /> : <Mic />}
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-label={
                  transcriptVisible ? "Hide transcript" : "Show transcript"
                }
                title={
                  transcriptVisible ? "Hide transcript" : "Show transcript"
                }
                onClick={() => setTranscriptVisible((visible) => !visible)}
              >
                {transcriptVisible ? <PanelRightClose /> : <PanelRightOpen />}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger
                  render={
                    <Button
                      type="button"
                      variant="destructive"
                      data-danger="true"
                      disabled={interviewState === "ending"}
                    >
                      <X /> End interview
                    </Button>
                  }
                />
                <AlertDialogContent className="interview-end-dialog">
                  <AlertDialogHeader>
                    <AlertDialogTitle>End this interview?</AlertDialogTitle>
                    <AlertDialogDescription>
                      AgentCV will send the final captured audio for
                      transcription, save completed turns, and close the live
                      connection. You can review the session in Interview
                      History.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep practicing</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void stopInterview()}>
                      End interview
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
          {error && (
            <p className="interview-room-error" role="alert">
              {error}
            </p>
          )}
        </section>

        {transcriptVisible && (
          <aside
            className="interview-room-transcript"
            aria-label="Interview transcript"
          >
            <header className="interview-room-transcript-head">
              <div>
                <h2>Conversation</h2>
                <p>Live transcript · questions and answers together</p>
              </div>
              <Badge variant="outline">
                {transcriptEntries.length + Number(Boolean(candidateDraft))}{" "}
                turns
              </Badge>
            </header>
            <div
              ref={transcriptViewportRef}
              className="interview-room-transcript-body"
              onScroll={(event) => {
                const target = event.currentTarget;
                const nearEnd =
                  target.scrollHeight - target.scrollTop - target.clientHeight <
                  72;
                setNearTranscriptEnd(nearEnd);
              }}
              aria-live="polite"
              aria-relevant="additions text"
            >
              {transcriptEntries.map((entry) => (
                <div
                  className="interview-room-turn"
                  data-speaker={entry.speaker}
                  key={entry.id}
                >
                  <span className="interview-room-turn-label">
                    {transcriptTimeLabel(entry.speaker)}
                  </span>
                  <div className="interview-room-turn-bubble">{entry.text}</div>
                </div>
              ))}
              {candidateDraft && (
                <div
                  className="interview-room-turn"
                  data-speaker="candidate"
                  data-partial="true"
                >
                  <span className="interview-room-turn-label">
                    <Mic /> You · live transcript
                  </span>
                  <div className="interview-room-turn-bubble">
                    {candidateDraft}
                  </div>
                </div>
              )}
              {!transcriptEntries.length && !candidateDraft && (
                <div className="interview-transcript-empty">
                  <AudioLines />
                  <b>Your conversation will appear here</b>
                  <p>
                    Questions and your answers will show together as each turn
                    happens.
                  </p>
                </div>
              )}
            </div>
            {!nearTranscriptEnd && (
              <button
                className="interview-jump-latest"
                type="button"
                onClick={() => {
                  const viewport = transcriptViewportRef.current;
                  viewport?.scrollTo({
                    top: viewport.scrollHeight,
                    behavior: "smooth",
                  });
                  setNearTranscriptEnd(true);
                }}
              >
                <ArrowDown /> Latest
              </button>
            )}
          </aside>
        )}
      </div>
      <span className="sr-only">Elapsed interview time {formattedElapsed}</span>
    </main>
  );
}
