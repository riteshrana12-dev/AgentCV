"use client";

import { useRef, useCallback, useEffect } from "react";

import { EventHandler, InterviewEvent } from "@/types/interview";

import { AudioPlayerService } from "@/services/audioPlayer.service";

import { WebRTCSessionService } from "@/services/webrtcSession.service";

const FRAME_TYPE_AUDIO_OUT = 0x02;
const FRAME_TYPE_AUDIO_OUT_CHUNK = 0x04;
const AUDIO_CHUNK_HEADER_BYTES = 9;
const MAX_AUDIO_CHUNKS = 1024;

type AudioChunkAssembly = {
  chunks: Array<Uint8Array | undefined>;
  expectedChunks: number;
  receivedChunks: number;
  totalBytes: number;
  timeout: number;
};

function clearAudioChunkAssemblies(assemblies: Map<number, AudioChunkAssembly>) {
  for (const assembly of assemblies.values()) window.clearTimeout(assembly.timeout);
  assemblies.clear();
}

function appendAudioChunk(
  assemblies: Map<number, AudioChunkAssembly>,
  frame: Uint8Array,
): Uint8Array | null {
  if (frame.byteLength <= AUDIO_CHUNK_HEADER_BYTES) return null;

  const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
  const messageId = view.getUint32(1, false);
  const chunkIndex = view.getUint16(5, false);
  const chunkCount = view.getUint16(7, false);
  if (!chunkCount || chunkCount > MAX_AUDIO_CHUNKS || chunkIndex >= chunkCount) {
    return null;
  }

  let assembly = assemblies.get(messageId);
  if (!assembly) {
    if (assemblies.size >= 4) {
      const oldestId = assemblies.keys().next().value;
      if (oldestId !== undefined) {
        const oldest = assemblies.get(oldestId);
        if (oldest) window.clearTimeout(oldest.timeout);
        assemblies.delete(oldestId);
      }
    }

    assembly = {
      chunks: Array.from({ length: chunkCount }),
      expectedChunks: chunkCount,
      receivedChunks: 0,
      totalBytes: 0,
      timeout: window.setTimeout(() => assemblies.delete(messageId), 15_000),
    };
    assemblies.set(messageId, assembly);
  }

  if (assembly.expectedChunks !== chunkCount || assembly.chunks[chunkIndex]) {
    return null;
  }

  const payload = frame.slice(AUDIO_CHUNK_HEADER_BYTES);
  assembly.chunks[chunkIndex] = payload;
  assembly.receivedChunks++;
  assembly.totalBytes += payload.byteLength;

  if (assembly.receivedChunks !== assembly.expectedChunks) return null;

  const completeFrame = new Uint8Array(assembly.totalBytes + 1);
  completeFrame[0] = FRAME_TYPE_AUDIO_OUT;
  let offset = 1;
  for (const chunk of assembly.chunks) {
    if (!chunk) return null;
    completeFrame.set(chunk, offset);
    offset += chunk.byteLength;
  }

  window.clearTimeout(assembly.timeout);
  assemblies.delete(messageId);
  return completeFrame;
}

export function useInterviewAudio(onEvent: EventHandler) {
  const socketRef = useRef(new WebRTCSessionService());
  const audioChunkAssembliesRef = useRef(new Map<number, AudioChunkAssembly>());

  const playerRef = useRef(new AudioPlayerService());

  const onEventRef = useRef(onEvent);
  const acceptAgentAudioRef = useRef(false);
  const sessionActiveRef = useRef(false);
  const fallbackDoneRef = useRef<Promise<void>>(Promise.resolve());
  const finishFallbackRef = useRef<(resumeMic: boolean) => void>(() => undefined);
  const fallbackResolveRef = useRef<() => void>(() => undefined);
  const micEnabledRef = useRef(false);
  const candidateListeningRef = useRef(false);
  const captureActiveRef = useRef(false);
  const agentSpeakingRef = useRef(false);
  const pendingAgentTextRef = useRef<string | null>(null);
  const agentPlaybackActiveRef = useRef(false);
  const suppressPlaybackCompleteRef = useRef(false);
  const agentAudioFinalRef = useRef(false);
  const fallbackPlaybackActiveRef = useRef(false);

  const publishPendingAgentText = useCallback(() => {
    const text = pendingAgentTextRef.current;
    if (!text) return;
    pendingAgentTextRef.current = null;
    onEventRef.current({ type: "agent_text", text });
  }, []);

  const notifyAgentPlaybackComplete = useCallback(() => {
    if (!sessionActiveRef.current) return;
    socketRef.current.notifyAgentPlaybackComplete();
  }, []);

  const stopMicCapture = useCallback(async () => {
    if (!captureActiveRef.current) {
      socketRef.current.setMicrophoneEnabled(false);
      return;
    }

    captureActiveRef.current = false;
    socketRef.current.setMicrophoneEnabled(false);
  }, []);

  const resumeListeningAfterPlayback = useCallback(async () => {
    micEnabledRef.current = true;
    await playerRef.current.waitForPlaybackEnd();
    await fallbackDoneRef.current;
    agentSpeakingRef.current = false;
    candidateListeningRef.current = true;
    if (micEnabledRef.current && !captureActiveRef.current) {
      captureActiveRef.current = true;
      socketRef.current.setMicrophoneEnabled(true);
    }
  }, []);

  const speakTextFallback = useCallback(async (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }

    if (!text?.trim() || !sessionActiveRef.current) {
      return;
    }

    agentSpeakingRef.current = true;
    candidateListeningRef.current = false;
    fallbackPlaybackActiveRef.current = true;
    fallbackDoneRef.current = new Promise((resolve) => {
      fallbackResolveRef.current = resolve;
    });
    window.speechSynthesis.cancel();
    let finished = false;
    const finish = (resumeMic: boolean) => {
      if (finished) return;
      finished = true;
      fallbackPlaybackActiveRef.current = false;
      fallbackResolveRef.current();
      fallbackResolveRef.current = () => undefined;
      if (resumeMic && agentAudioFinalRef.current && sessionActiveRef.current) {
        agentSpeakingRef.current = false;
        agentAudioFinalRef.current = false;
        notifyAgentPlaybackComplete();
      }
      onEventRef.current({ type: "agent_audio_activity", playing: false });
    };
    finishFallbackRef.current = (resumeMic) => finish(resumeMic);

    // Mark fallback active before waiting so agent_audio_final cannot tell the
    // server playback is complete while the browser is still speaking the tail.
    // A barge-in resolves this wait and cancels the pending fallback.
    await playerRef.current.waitForPlaybackEnd();
    if (!sessionActiveRef.current || candidateListeningRef.current) {
      finish(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "en-US";
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.onstart = () => {
      publishPendingAgentText();
      onEventRef.current({ type: "agent_audio_activity", playing: true });
    };
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(true);
    window.speechSynthesis.speak(utterance);
  }, [notifyAgentPlaybackComplete, publishPendingAgentText]);

  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  useEffect(() => {
    return playerRef.current.subscribePlaybackState((playing) => {
      onEventRef.current({ type: "agent_audio_activity", playing });
      if (playing) {
        agentPlaybackActiveRef.current = true;
      } else if (agentPlaybackActiveRef.current) {
        agentPlaybackActiveRef.current = false;
        if (suppressPlaybackCompleteRef.current) {
          suppressPlaybackCompleteRef.current = false;
        } else if (
          agentAudioFinalRef.current &&
          !fallbackPlaybackActiveRef.current
        ) {
          agentAudioFinalRef.current = false;
          notifyAgentPlaybackComplete();
        }
      }
    });
  }, [notifyAgentPlaybackComplete]);

  const handleTransportEvent = useCallback((event: InterviewEvent) => {
    if (event.type === "transport_error") {
      sessionActiveRef.current = false;
      micEnabledRef.current = false;
      finishFallbackRef.current(false);
      playerRef.current.stopPlayback();
      void stopMicCapture();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    }
    onEventRef.current(event);
  }, [stopMicCapture]);

  const handleServerMessage = useCallback(async (event: MessageEvent) => {
    if (typeof event.data === "string") {
      try {
        const parsed = JSON.parse(event.data) as InterviewEvent;

        if (parsed.type === "state_change") {
          if (parsed.state === "listening") {
            await resumeListeningAfterPlayback();
          }

          if (parsed.state === "thinking") {
            agentSpeakingRef.current = false;
            candidateListeningRef.current = false;
          }

          if (parsed.state === "speaking") {
            candidateListeningRef.current = false;
            agentSpeakingRef.current = true;
            agentAudioFinalRef.current = false;
          }

          if (parsed.state === "ended") {
            agentSpeakingRef.current = false;
            candidateListeningRef.current = false;
          }
        }

        if (parsed.type === "barge_in") {
          // Stop any queued or currently playing agent audio immediately. Keep
          // the microphone track live so the interrupted answer is preserved.
          suppressPlaybackCompleteRef.current = agentPlaybackActiveRef.current;
          acceptAgentAudioRef.current = false;
          agentSpeakingRef.current = false;
          candidateListeningRef.current = true;
          agentAudioFinalRef.current = false;
          pendingAgentTextRef.current = null;
          finishFallbackRef.current(false);
          clearAudioChunkAssemblies(audioChunkAssembliesRef.current);
          playerRef.current.stopPlayback();
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
          }
        }

        if (parsed.type === "agent_audio_final") {
          agentAudioFinalRef.current = true;
          acceptAgentAudioRef.current = false;
          if (fallbackPlaybackActiveRef.current) return;
          if (!playerRef.current.isPlaying()) {
            agentAudioFinalRef.current = false;
            notifyAgentPlaybackComplete();
          }
          return;
        }

        if (parsed.type === "ended") {
          sessionActiveRef.current = false;
          micEnabledRef.current = false;
          candidateListeningRef.current = false;
          agentSpeakingRef.current = false;
          pendingAgentTextRef.current = null;
          finishFallbackRef.current(false);
          clearAudioChunkAssemblies(audioChunkAssembliesRef.current);
          await stopMicCapture();
          playerRef.current.stopPlayback();
          socketRef.current.disconnect();
        }

        if (parsed.type === "agent_text") {
          acceptAgentAudioRef.current = true;
          pendingAgentTextRef.current = parsed.text;
          agentSpeakingRef.current = true;
          candidateListeningRef.current = false;
          finishFallbackRef.current(false);
          fallbackDoneRef.current = new Promise((resolve) => {
            fallbackResolveRef.current = resolve;
          });
          finishFallbackRef.current = () => fallbackResolveRef.current();
        }

        if (parsed.type === "agent_audio_fallback") {
          pendingAgentTextRef.current = parsed.text;
          agentSpeakingRef.current = true;
          candidateListeningRef.current = false;
          if (typeof window !== "undefined" && "speechSynthesis" in window) {
            void speakTextFallback(parsed.text);
          } else {
            publishPendingAgentText();
            finishFallbackRef.current(false);
            notifyAgentPlaybackComplete();
          }
          return;
        }

        if (parsed.type === "agent_text") {
          // Publish only when audio playback actually starts, so the displayed
          // question stays aligned with the first audible word.
          return;
        }

        onEventRef.current(parsed);
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        onEventRef.current({
          type: "error",
          detail: error instanceof Error ? error.message : "Interview audio handling failed.",
        });
      }
      }
      return;
    }

    let buf = new Uint8Array(event.data);
    if (buf[0] === FRAME_TYPE_AUDIO_OUT_CHUNK) {
      const completeFrame = appendAudioChunk(audioChunkAssembliesRef.current, buf);
      if (!completeFrame) return;
      buf = completeFrame;
    }

    const frameType = buf[0];
    const payload = buf.slice(1);

    if (frameType === FRAME_TYPE_AUDIO_OUT) {
      if (!acceptAgentAudioRef.current) return;
      agentSpeakingRef.current = true;
      window.speechSynthesis?.cancel();
      finishFallbackRef.current(false);
      const audioText = pendingAgentTextRef.current;
      pendingAgentTextRef.current = null;
      try {
        await playerRef.current.playChunk(payload, () => {
          if (audioText) onEventRef.current({ type: "agent_text", text: audioText });
        });
      } catch {
        onEventRef.current({
          type: "error",
          detail: "Could not play the interview question audio; using browser speech instead.",
        });
        const text = audioText ?? pendingAgentTextRef.current;
        if (text && typeof window !== "undefined" && "speechSynthesis" in window) {
          pendingAgentTextRef.current = text;
          void speakTextFallback(text);
        } else {
          publishPendingAgentText();
          notifyAgentPlaybackComplete();
        }
      }
    }
  }, [
    resumeListeningAfterPlayback,
    speakTextFallback,
    stopMicCapture,
    publishPendingAgentText,
    notifyAgentPlaybackComplete,
  ]);

  const connect = useCallback(
    async (apiBaseUrl: string, sessionId: string) => {
      sessionActiveRef.current = true;
      candidateListeningRef.current = false;
      try {
        await socketRef.current.connect(
          apiBaseUrl,
          sessionId,
          handleServerMessage,
          handleTransportEvent,
        );
      } catch (error) {
        sessionActiveRef.current = false;
        throw error;
      }
    },
    [handleServerMessage, handleTransportEvent],
  );

  const startCapture = useCallback(async () => {
    sessionActiveRef.current = true;
    micEnabledRef.current = true;
    if (!captureActiveRef.current) {
      captureActiveRef.current = true;
      socketRef.current.setMicrophoneEnabled(true);
    }
  }, []);

  const stopCapture = useCallback(async () => {
    sessionActiveRef.current = false;
    micEnabledRef.current = false;
    candidateListeningRef.current = false;
    finishFallbackRef.current(false);
    clearAudioChunkAssemblies(audioChunkAssembliesRef.current);
    playerRef.current.stopPlayback();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    await stopMicCapture();
    // Give the final WebRTC media packets time to reach Node before the stop
    // command travels over the separate data channel.
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    await socketRef.current.stopAndWait();
  }, [stopMicCapture]);

  const disconnect = useCallback(async () => {
    sessionActiveRef.current = false;
    micEnabledRef.current = false;
    candidateListeningRef.current = false;
    agentSpeakingRef.current = false;
    await stopMicCapture();

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    finishFallbackRef.current(false);
    clearAudioChunkAssemblies(audioChunkAssembliesRef.current);

    await playerRef.current.destroy();

    socketRef.current.disconnect();
  }, [stopMicCapture]);

  useEffect(() => {
    return () => {
      void disconnect();
    };
  }, [disconnect]);

  return {
    connect,
    startCapture,
    stopCapture,
    disconnect,
  };
}
