import type { EventHandler } from "@/types/interview";
import { authenticatedFetch } from "@/services/authenticatedFetch";

export type WebRTCSignalType = "offer" | "answer" | "candidate";

export type WebRTCSignalPayload = {
  sessionId: string;
  peerId: string;
  type: WebRTCSignalType;
  payload?: Record<string, unknown> | null;
};

export class WebRTCSessionService {
  private peerConnection: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private pollingHandle: number | null = null;
  private apiBaseUrl = "http://localhost:3001/api/v1";
  private sessionId = "";
  private peerId = "";
  private messageHandler: ((event: MessageEvent) => void) | null = null;
  private eventHandler: EventHandler | null = null;
  private pendingRemoteCandidates: RTCIceCandidateInit[] = [];
  private microphoneStream: MediaStream | null = null;
  private stopResolver: (() => void) | null = null;
  private stopRejecter: ((error: Error) => void) | null = null;
  private stopping = false;

  async connect(
    apiBaseUrl: string,
    sessionId: string,
    onMessage: (event: MessageEvent) => void,
    onEvent: EventHandler,
    preparedMicrophoneStream?: MediaStream | null,
  ) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support microphone capture.");
    }
    if (!("RTCPeerConnection" in window)) {
      throw new Error("WebRTC is not supported in this browser.");
    }

    this.apiBaseUrl = apiBaseUrl.replace(/\/$/, "");
    this.sessionId = sessionId;
    this.peerId = crypto.randomUUID();
    this.messageHandler = onMessage;
    this.eventHandler = onEvent;
    this.pendingRemoteCandidates = [];
    this.stopping = false;
    console.info("[Interview WebRTC] Connection attempt started", {
      sessionId,
      peerId: this.peerId,
      suppliedMicrophoneStream: Boolean(preparedMicrophoneStream?.active),
    });

    const iceConfigResponse = await authenticatedFetch(`${this.apiBaseUrl}/interview/webrtc/ice-config`, {
      credentials: "include",
      cache: "no-store",
    });
    const iceConfig = (await iceConfigResponse.json().catch(() => ({}))) as {
      iceServers?: RTCIceServer[];
      message?: string;
    };
    if (!iceConfigResponse.ok) {
      throw new Error(iceConfig.message ?? "Could not load WebRTC ICE configuration.");
    }
    if (!iceConfig.iceServers?.length) {
      throw new Error("The backend returned no WebRTC ICE servers.");
    }
    console.info("[Interview WebRTC] ICE configuration loaded", {
      sessionId,
      peerId: this.peerId,
      iceServerCount: iceConfig.iceServers.length,
    });

    const microphoneStream = preparedMicrophoneStream?.active
      ? new MediaStream(preparedMicrophoneStream.getAudioTracks().map((track) => track.clone()))
      : await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
    this.microphoneStream = microphoneStream;
    for (const track of microphoneStream.getAudioTracks()) {
      const settings = track.getSettings();
      const processingStatus = {
        type: "audio_processing" as const,
        echoCancellation: typeof settings.echoCancellation === "boolean"
          ? settings.echoCancellation
          : null,
        noiseSuppression: settings.noiseSuppression ?? null,
        autoGainControl: settings.autoGainControl ?? null,
      };
      console.info("[Interview audio] Browser microphone processing", processingStatus);
      this.eventHandler?.(processingStatus);
      track.enabled = false;
    }

    const peerConnection = new RTCPeerConnection({ iceServers: iceConfig.iceServers });
    this.peerConnection = peerConnection;
    console.info("[Interview WebRTC] Peer connection created", {
      sessionId: this.sessionId,
      peerId: this.peerId,
      audioTrackCount: microphoneStream.getAudioTracks().length,
    });
    for (const track of microphoneStream.getAudioTracks()) {
      peerConnection.addTrack(track, microphoneStream);
    }

    const dataChannel = peerConnection.createDataChannel("interview", {
      ordered: true,
    });
    this.dataChannel = dataChannel;

    let resolveOpen!: () => void;
    let rejectOpen!: (error: Error) => void;
    const channelOpened = new Promise<void>((resolve, reject) => {
      resolveOpen = resolve;
      rejectOpen = reject;
    });

    dataChannel.onopen = () => {
      console.info("[Interview WebRTC] DataChannel opened", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        label: dataChannel.label,
        peerState: peerConnection.connectionState,
        iceState: peerConnection.iceConnectionState,
        sctpState: peerConnection.sctp?.state ?? "unavailable",
      });
      resolveOpen();
    };

    dataChannel.onmessage = (event) => {
      if (typeof event.data === "string") {
        try {
          const parsed = JSON.parse(event.data) as {
            type?: string;
            state?: string;
            reason?: string;
          };
          if (["state_change", "interview_ready", "error", "ended"].includes(parsed.type ?? "")) {
            console.info("[Interview WebRTC] Server event received", {
              sessionId: this.sessionId,
              peerId: this.peerId,
              type: parsed.type,
              ...(parsed.state ? { state: parsed.state } : {}),
              ...(parsed.reason ? { reason: parsed.reason } : {}),
            });
          }
          if (parsed.type === "ended") {
            this.resolveStopWait();
          }
        } catch {
          // The interview hook will report or ignore malformed event messages.
        }
      }
      this.messageHandler?.(event);
    };

    dataChannel.onerror = (event) => {
      void this.reportDataChannelError(event, peerConnection, dataChannel);
    };

    dataChannel.onclose = () => {
      console.warn("[Interview WebRTC] DataChannel closed", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        channelState: dataChannel.readyState,
        peerState: peerConnection.connectionState,
        iceState: peerConnection.iceConnectionState,
        sctpState: peerConnection.sctp?.state ?? "unavailable",
        stopping: this.stopping,
      });
      this.rejectStopWait(new Error("WebRTC data channel closed before the interview ended."));
      if (!this.stopping) this.failTransport("WebRTC data channel closed unexpectedly.");
    };

    peerConnection.onicecandidate = (event) => {
      if (!event.candidate) return;
      console.info("[Interview WebRTC] Local ICE candidate gathered", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        candidateType: event.candidate.type,
        protocol: event.candidate.protocol,
      });
      void this.sendSignal({
        sessionId: this.sessionId,
        peerId: this.peerId,
        type: "candidate",
        payload: { candidate: event.candidate.toJSON() },
      }).catch((error) => this.reportError(error));
    };

    peerConnection.onconnectionstatechange = () => {
      console.info("[Interview WebRTC] Peer state changed", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        peerState: peerConnection.connectionState,
        iceState: peerConnection.iceConnectionState,
        signalingState: peerConnection.signalingState,
        sctpState: peerConnection.sctp?.state ?? "unavailable",
      });
      if (peerConnection.connectionState === "connected") {
        void this.logSelectedIcePair(peerConnection);
      }
      if (peerConnection.connectionState === "failed") {
        const detail = "WebRTC connection failed. Please retry the interview.";
        this.failTransport(detail);
        rejectOpen(new Error(detail));
      }
    };
    peerConnection.oniceconnectionstatechange = () => {
      console.info("[Interview WebRTC] ICE state changed", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        iceState: peerConnection.iceConnectionState,
        peerState: peerConnection.connectionState,
      });
    };
    peerConnection.onsignalingstatechange = () => {
      console.info("[Interview WebRTC] Signaling state changed", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        signalingState: peerConnection.signalingState,
      });
    };
    peerConnection.sctp?.addEventListener("statechange", () => {
      console.info("[Interview WebRTC] SCTP state changed", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        sctpState: peerConnection.sctp?.state ?? "unavailable",
        peerState: peerConnection.connectionState,
        iceState: peerConnection.iceConnectionState,
      });
    });

    const timeout = window.setTimeout(() => {
      rejectOpen(new Error("Timed out waiting for the WebRTC data channel."));
    }, 20_000);

    try {
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      console.info("[Interview WebRTC] Sending offer", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        signalingState: peerConnection.signalingState,
        iceGatheringState: peerConnection.iceGatheringState,
      });
      await this.sendSignal({
        sessionId: this.sessionId,
        peerId: this.peerId,
        type: "offer",
        payload: { sdp: offer.sdp, type: offer.type },
      });
      this.startPollingForSignals();
      await channelOpened;
    } catch (error) {
      console.error("[Interview WebRTC] Connection setup failed", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        peerState: peerConnection.connectionState,
        iceState: peerConnection.iceConnectionState,
        signalingState: peerConnection.signalingState,
        error: error instanceof Error ? error.message : String(error),
      });
      await this.stop("connect_failed");
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  setMicrophoneEnabled(enabled: boolean) {
    for (const track of this.microphoneStream?.getAudioTracks() ?? []) {
      track.enabled = enabled;
    }
  }

  notifyAgentPlaybackComplete() {
    if (this.dataChannel?.readyState !== "open") return false;
    this.dataChannel.send(JSON.stringify({ type: "agent_playback_complete" }));
    return true;
  }

  beginInterview() {
    if (!this.dataChannel || this.dataChannel.readyState !== "open") {
      throw new Error("The interview connection is not ready yet.");
    }
    console.info("[Interview WebRTC] Interview start command sent", {
      sessionId: this.sessionId,
      peerId: this.peerId,
    });
    this.dataChannel.send(JSON.stringify({ type: "start_interview" }));
  }

  async stopAndWait() {
    if (!this.dataChannel || this.dataChannel.readyState !== "open") return;

    const ended = new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        this.stopResolver = null;
        this.stopRejecter = null;
        reject(new Error("Timed out waiting for the AI engine to finish the interview."));
      }, 20_000);

      this.stopResolver = () => {
        window.clearTimeout(timeout);
        this.stopResolver = null;
        this.stopRejecter = null;
        resolve();
      };
      this.stopRejecter = (error) => {
        window.clearTimeout(timeout);
        this.stopResolver = null;
        this.stopRejecter = null;
        reject(error);
      };
    });

    this.dataChannel.send(JSON.stringify({ type: "stop" }));
    await ended;
  }

  isConnected(): boolean {
    return this.dataChannel?.readyState === "open";
  }

  async stop(reason = "explicit_stop") {
    this.stopping = true;
    if (this.sessionId && this.peerId) {
      console.info("[Interview WebRTC] Local transport teardown started", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        reason,
        peerState: this.peerConnection?.connectionState ?? "unavailable",
        iceState: this.peerConnection?.iceConnectionState ?? "unavailable",
        dataChannelState: this.dataChannel?.readyState ?? "unavailable",
        sctpState: this.peerConnection?.sctp?.state ?? "unavailable",
      });
    }
    if (this.sessionId && this.peerId) {
      void authenticatedFetch(`${this.apiBaseUrl}/interview/webrtc/close`, {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: this.sessionId, peerId: this.peerId }),
      }).catch(() => undefined);
    }

    if (this.pollingHandle !== null) {
      window.clearInterval(this.pollingHandle);
      this.pollingHandle = null;
    }

    this.rejectStopWait(new Error("Interview connection closed."));
    this.dataChannel?.close();
    this.peerConnection?.close();
    this.microphoneStream?.getTracks().forEach((track) => track.stop());
    this.dataChannel = null;
    this.peerConnection = null;
    this.microphoneStream = null;
    this.pendingRemoteCandidates = [];
  }

  disconnect() {
    void this.stop("disconnect_requested");
  }

  private async sendSignal(signal: WebRTCSignalPayload) {
    const response = await authenticatedFetch(`${this.apiBaseUrl}/interview/webrtc/signal`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signal),
    });

    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      throw new Error(body.message ?? "Failed to send WebRTC signal.");
    }
  }

  private startPollingForSignals() {
    let pollInFlight = false;
    let consecutiveFailures = 0;

    const poll = async () => {
      if (pollInFlight || !this.peerConnection) return;
      pollInFlight = true;

      try {
        const response = await authenticatedFetch(
          `${this.apiBaseUrl}/interview/webrtc/signal?sessionId=${encodeURIComponent(this.sessionId)}&peerId=${encodeURIComponent(this.peerId)}`,
          {
            credentials: "include",
            cache: "no-store",
            headers: { "Cache-Control": "no-cache" },
          },
        );
        // A cached, unchanged signal response is a normal empty poll, not a
        // signaling failure. In particular, it must not trigger teardown.
        if (response.status === 304) {
          consecutiveFailures = 0;
          return;
        }
        if (!response.ok) throw new Error("Failed to retrieve WebRTC signals.");
        consecutiveFailures = 0;

        const data = (await response.json()) as {
          signals?: Array<{
            peerId: string;
            type: WebRTCSignalType;
            payload?: Record<string, unknown> | null;
          }>;
        };

        const signals = data.signals ?? [];
        const answer = signals.find((signal) => signal.type === "answer");
        if (answer?.payload?.sdp && this.peerConnection.signalingState !== "stable") {
          await this.peerConnection.setRemoteDescription({
            type: "answer",
            sdp: String(answer.payload.sdp),
          });

          for (const candidate of this.pendingRemoteCandidates.splice(0)) {
            await this.addRemoteCandidate(candidate);
          }
        }

        for (const signal of signals) {
          if (signal.type !== "candidate" || !signal.payload?.candidate) continue;
          const candidate = signal.payload.candidate as RTCIceCandidateInit;
          if (this.peerConnection.remoteDescription) {
            await this.addRemoteCandidate(candidate);
          } else {
            this.pendingRemoteCandidates.push(candidate);
          }
        }
      } catch (error) {
        consecutiveFailures++;
        if (consecutiveFailures >= 5) {
          this.failTransport(
            error instanceof Error
              ? error.message
              : "WebRTC signaling stopped responding.",
          );
        } else {
          this.reportError(error);
        }
      } finally {
        pollInFlight = false;
      }
    };

    void poll();
    this.pollingHandle = window.setInterval(() => void poll(), 500);
  }

  private async addRemoteCandidate(candidate: RTCIceCandidateInit) {
    try {
      await this.peerConnection?.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (error) {
      this.reportError(error);
    }
  }

  private resolveStopWait() {
    this.stopResolver?.();
  }

  private rejectStopWait(error: Error) {
    this.stopRejecter?.(error);
  }

  private reportError(error: unknown) {
    console.error("[Interview WebRTC] Signaling request failed", {
      sessionId: this.sessionId,
      peerId: this.peerId,
      peerState: this.peerConnection?.connectionState ?? "unavailable",
      iceState: this.peerConnection?.iceConnectionState ?? "unavailable",
      error: error instanceof Error ? error.message : String(error),
    });
    this.eventHandler?.({
      type: "error",
      detail: error instanceof Error ? error.message : "WebRTC signaling failed.",
    });
  }

  private async reportDataChannelError(
    event: Event,
    peerConnection: RTCPeerConnection,
    dataChannel: RTCDataChannel,
  ) {
    const rtcError =
      typeof RTCErrorEvent !== "undefined" && event instanceof RTCErrorEvent
        ? event.error
        : null;
    const details = [
      "WebRTC data channel error",
      `ICE=${peerConnection.iceConnectionState}`,
      `peer=${peerConnection.connectionState}`,
      `channel=${dataChannel.readyState}`,
    ];

    if (rtcError) {
      if (rtcError.message) details.push(`error=${rtcError.message}`);
      details.push(`errorCode=${rtcError.errorDetail}`);
      if (rtcError.sctpCauseCode !== undefined) {
        details.push(`sctpCauseCode=${rtcError.sctpCauseCode}`);
      }
    }

    // Log before awaiting getStats: onclose may run teardown while stats are collected.
    console.error("[Interview WebRTC] DataChannel SCTP error", {
      sessionId: this.sessionId,
      peerId: this.peerId,
      eventType: event.type,
      error: rtcError
        ? {
            name: rtcError.name,
            message: rtcError.message,
            errorDetail: rtcError.errorDetail,
            sctpCauseCode: rtcError.sctpCauseCode,
            receivedAlert: rtcError.receivedAlert,
            sentAlert: rtcError.sentAlert,
          }
        : event,
      channel: {
        label: dataChannel.label,
        state: dataChannel.readyState,
        bufferedAmount: dataChannel.bufferedAmount,
        maxRetransmits: dataChannel.maxRetransmits,
        maxPacketLifeTime: dataChannel.maxPacketLifeTime,
      },
      peer: {
        connectionState: peerConnection.connectionState,
        iceConnectionState: peerConnection.iceConnectionState,
        signalingState: peerConnection.signalingState,
      },
      sctp: {
        state: peerConnection.sctp?.state ?? "unavailable",
        maxMessageSize: peerConnection.sctp?.maxMessageSize ?? "unavailable",
      },
    });

    try {
      const stats = await peerConnection.getStats();
      stats.forEach((report) => {
        if (report.type === "transport") {
          details.push(`DTLS=${report.dtlsState}`, `ICE-transport=${report.iceState}`);
        } else if (
          report.type === "data-channel" &&
          report.label === dataChannel.label
        ) {
          details.push(
            `SCTP-channel=${report.state}`,
            `messagesSent=${report.messagesSent}`,
            `messagesReceived=${report.messagesReceived}`,
          );
        }
      });
    } catch {
      details.push("stats=unavailable");
    }

    console.info("[Interview WebRTC] DataChannel stats at failure", {
      sessionId: this.sessionId,
      detail: details.join("; "),
    });

    this.failTransport(details.join("; "));
  }

  private failTransport(detail: string) {
    console.error("[Interview WebRTC] Transport marked failed", {
      sessionId: this.sessionId,
      peerId: this.peerId,
      detail,
      peerState: this.peerConnection?.connectionState ?? "unavailable",
      iceState: this.peerConnection?.iceConnectionState ?? "unavailable",
      dataChannelState: this.dataChannel?.readyState ?? "unavailable",
      sctpState: this.peerConnection?.sctp?.state ?? "unavailable",
    });
    this.eventHandler?.({ type: "transport_error", detail });
    void this.stop("transport_failed");
  }

  private async logSelectedIcePair(peerConnection: RTCPeerConnection) {
    try {
      const stats = await peerConnection.getStats();
      const pairs = [...stats.values()].filter(
        (report) => report.type === "candidate-pair",
      ) as Array<RTCIceCandidatePairStats & { selected?: boolean }>;
      const selectedPair =
        pairs.find((pair) => pair.selected) ??
        pairs.find((pair) => pair.nominated && pair.state === "succeeded");
      if (!selectedPair) {
        console.info("[Interview WebRTC] No selected ICE candidate pair in stats yet", {
          sessionId: this.sessionId,
          peerId: this.peerId,
          peerState: peerConnection.connectionState,
          iceState: peerConnection.iceConnectionState,
        });
        return;
      }

      const local = stats.get(selectedPair.localCandidateId) as
        | RTCIceCandidateStats
        | undefined;
      const remote = stats.get(selectedPair.remoteCandidateId) as
        | RTCIceCandidateStats
        | undefined;
      console.info("[Interview WebRTC] Selected ICE candidate pair", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        localCandidateType: local?.candidateType ?? "unknown",
        remoteCandidateType: remote?.candidateType ?? "unknown",
        protocol: selectedPair.protocol ?? local?.protocol ?? "unknown",
        relayProtocol: local?.relayProtocol ?? null,
        roundTripTimeSeconds: selectedPair.currentRoundTripTime ?? null,
        iceState: peerConnection.iceConnectionState,
      });
    } catch (error) {
      console.warn("[Interview WebRTC] Could not read selected ICE pair", {
        sessionId: this.sessionId,
        peerId: this.peerId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
