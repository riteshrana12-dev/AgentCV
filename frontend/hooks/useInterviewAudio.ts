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
  const micEnabledRef = useRef(false);
  const userMutedRef = useRef(false);
  const candidateListeningRef = useRef(false);
  const captureActiveRef = useRef(false);
  const agentSpeakingRef = useRef(false);
  const pendingAgentTextRef = useRef<string | null>(null);
  const agentPlaybackActiveRef = useRef(false);
  const suppressPlaybackCompleteRef = useRef(false);
  const agentAudioFinalRef = useRef(false);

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
    micEnabledRef.current = !userMutedRef.current;
    await playerRef.current.waitForPlaybackEnd();
    agentSpeakingRef.current = false;
    candidateListeningRef.current = true;
    if (micEnabledRef.current && !captureActiveRef.current) {
      captureActiveRef.current = true;
      socketRef.current.setMicrophoneEnabled(true);
    }
  }, []);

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
        } else if (agentAudioFinalRef.current) {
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
      playerRef.current.stopPlayback();
      void stopMicCapture();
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
          clearAudioChunkAssemblies(audioChunkAssembliesRef.current);
          playerRef.current.stopPlayback();
        }

        if (parsed.type === "agent_audio_final") {
          agentAudioFinalRef.current = true;
          acceptAgentAudioRef.current = false;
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
      const audioText = pendingAgentTextRef.current;
      pendingAgentTextRef.current = null;
      try {
        await playerRef.current.playChunk(payload, () => {
          if (audioText) onEventRef.current({ type: "agent_text", text: audioText });
        });
      } catch {
        onEventRef.current({
          type: "error",
          detail: "Could not play the question audio. You can still read the question and respond.",
        });
        if (audioText) onEventRef.current({ type: "agent_text", text: audioText });
        notifyAgentPlaybackComplete();
      }
    }
  }, [
    resumeListeningAfterPlayback,
    stopMicCapture,
    notifyAgentPlaybackComplete,
  ]);

  const connect = useCallback(
    async (apiBaseUrl: string, sessionId: string, preparedMicrophoneStream?: MediaStream | null) => {
      sessionActiveRef.current = true;
      candidateListeningRef.current = false;
      try {
        await socketRef.current.connect(
          apiBaseUrl,
          sessionId,
          handleServerMessage,
          handleTransportEvent,
          preparedMicrophoneStream,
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
    userMutedRef.current = false;
    micEnabledRef.current = true;
    if (!captureActiveRef.current) {
      captureActiveRef.current = true;
      socketRef.current.setMicrophoneEnabled(true);
    }
  }, []);

  const beginInterview = useCallback(() => {
    socketRef.current.beginInterview();
  }, []);

  const preparePlayback = useCallback(async () => {
    await playerRef.current.preparePlayback();
  }, []);

  const setMuted = useCallback((muted: boolean) => {
    userMutedRef.current = muted;
    micEnabledRef.current = !muted;
    socketRef.current.setMicrophoneEnabled(!muted && captureActiveRef.current);
  }, []);

  const getOutputAmplitude = useCallback(() => playerRef.current.getOutputAmplitude(), []);

  const stopCapture = useCallback(async () => {
    sessionActiveRef.current = false;
    micEnabledRef.current = false;
    candidateListeningRef.current = false;
    clearAudioChunkAssemblies(audioChunkAssembliesRef.current);
    playerRef.current.stopPlayback();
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
    beginInterview,
    preparePlayback,
    stopCapture,
    disconnect,
    setMuted,
    getOutputAmplitude,
  };
}
