import WebSocket, { type RawData } from "ws";
import {
  RTCPeerConnection,
  RTCDataChannel,
  RTCIceCandidate,
  RTCSessionDescription,
} from "werift";
import type { RTCIceCandidateInit } from "werift";
import type { InterviewMode, Prisma } from "@prisma/client";
import Client from "../config/prismaClient";
import { clearWebRTCSignals, storeWebRTCSignal } from "./signalStore";
import { getInterviewIceServers } from "./iceConfig";
import {
  cacheInterviewRecoveryTurn,
  deleteInterviewRecoverySnapshot,
  getInterviewRecoverySnapshot,
} from "../services/interviewRecoveryCache.service";
import {
  deleteInterviewGithubPreparation,
  getPreparedStandardInterviewContext,
} from "../services/interviewGithubContext.service";

export type InterviewSessionInit = {
  interviewMode?: InterviewMode;
  adaptiveContext?: Prisma.JsonValue | null;
  projectContext?: Prisma.JsonValue | null;
  resumeText?: string | null;
  jd?: string | null;
  position?: string | null;
  companyName?: string | null;
  difficulty?: string | null;
  interviewType?: string | null;
  focusAreas?: string[] | string | null;
  duration?: number | null;
  githubUsername?: string | null;
};

function isJsonObject(
  value: Prisma.JsonValue | null | undefined,
): value is Prisma.JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

type QueuedMessage = { data: string | Buffer; binary: boolean };

export type PeerBridge = {
  sessionId: string;
  peer: RTCPeerConnection;
  aiSocket: WebSocket | null;
  dataChannel: RTCDataChannel | null;
  peerId: string;
  remoteDescriptionSet: boolean;
  pendingRemoteCandidates: RTCIceCandidateInit[];
  pendingAiMessages: QueuedMessage[];
  pendingClientMessages: QueuedMessage[];
  persistenceQueue: Promise<void>;
  started: boolean;
  interviewBegan: boolean;
  ended: boolean;
  closing: boolean;
};

const bridgeBySession = new Map<string, PeerBridge>();
const MAX_QUEUED_MESSAGES = 256;
const OPUS_FRAME_HEADER_BYTES = 7;
const AUDIO_OUT_FRAME_TYPE = 0x02;
const AUDIO_OUT_CHUNK_FRAME_TYPE = 0x04;
const DATA_CHANNEL_AUDIO_MESSAGE_LIMIT = 32 * 1024;
const AUDIO_CHUNK_HEADER_BYTES = 9;
let nextAudioMessageId = 0;

function logTransportEvent(
  event: string,
  bridge: Pick<PeerBridge, "sessionId" | "peerId">,
  details: Record<string, unknown> = {},
) {
  console.info("[Interview transport]", {
    event,
    sessionId: bridge.sessionId,
    peerId: bridge.peerId,
    ...details,
  });
}

function enqueuePersistence(bridge: PeerBridge, task: () => Promise<void>) {
  bridge.persistenceQueue = bridge.persistenceQueue
    .catch((error) => {
      console.error(
        `Prior interview persistence failed for ${bridge.sessionId}:`,
        error,
      );
    })
    .then(task)
    .catch((error) => {
      console.error(
        `Interview persistence failed for ${bridge.sessionId}:`,
        error,
      );
    });
}

function buildAiInitPayload(
  session: InterviewSessionInit,
  recovery: Awaited<ReturnType<typeof getInterviewRecoverySnapshot>>,
  preparedContext: Awaited<
    ReturnType<typeof getPreparedStandardInterviewContext>
  >,
) {
  const standardContext = {
    mode: "standard",
    resume_text: session.resumeText ?? "",
    jd_text: session.jd ?? "",
    position: session.position ?? "",
    company_name: session.companyName ?? "",
    difficulty: session.difficulty ?? "mid",
    interview_type: session.interviewType ?? "mixed",
    focus_areas: Array.isArray(session.focusAreas)
      ? session.focusAreas.join(", ")
      : (session.focusAreas ?? ""),
    duration_minutes: session.duration ?? 15,
  };
  let sessionContext: Prisma.JsonObject;
  if (session.interviewMode === "adaptive") {
    if (
      !isJsonObject(session.adaptiveContext) ||
      session.adaptiveContext.mode !== "adaptive"
    ) {
      throw new Error("Adaptive interview context is missing or invalid.");
    }
    sessionContext = session.adaptiveContext;
  } else if (session.interviewMode === "project") {
    if (!isJsonObject(session.projectContext)) {
      throw new Error("Project interview context is missing or invalid.");
    }
    sessionContext = {
      mode: "project",
      duration_minutes: session.duration ?? 15,
      difficulty: session.difficulty ?? "mid",
      project: session.projectContext,
    };
  } else {
    sessionContext = standardContext;
  }
  const context =
    recovery?.context ??
    (session.interviewMode === "standard" && preparedContext
      ? preparedContext
      : sessionContext);
  const isConversationReconnect = Boolean(
    recovery &&
    (recovery.status === "in_progress" || recovery.turns.length > 0),
  );

  return {
    type: "init",
    context,
    resume_state: recovery
      ? {
          is_reconnect: isConversationReconnect,
          started_at: recovery.startedAt,
          duration_minutes: recovery.durationMinutes,
          remaining_seconds: recovery.remainingSeconds,
          turns: recovery.turns,
        }
      : null,
  };
}

function sendDataChannelMessage(bridge: PeerBridge, message: QueuedMessage) {
  if (
    message.binary &&
    Buffer.isBuffer(message.data) &&
    message.data[0] === AUDIO_OUT_FRAME_TYPE &&
    message.data.length > DATA_CHANNEL_AUDIO_MESSAGE_LIMIT
  ) {
    const audio = message.data.subarray(1);
    const chunkPayloadSize =
      DATA_CHANNEL_AUDIO_MESSAGE_LIMIT - AUDIO_CHUNK_HEADER_BYTES;
    const totalChunks = Math.ceil(audio.length / chunkPayloadSize);
    const messageId = (nextAudioMessageId = (nextAudioMessageId + 1) >>> 0);

    console.info(
      `Fragmenting WebRTC audio for session ${bridge.sessionId}: ` +
        `${audio.length} bytes into ${totalChunks} data-channel messages`,
    );

    for (let index = 0; index < totalChunks; index++) {
      const start = index * chunkPayloadSize;
      const end = Math.min(start + chunkPayloadSize, audio.length);
      const fragment = Buffer.allocUnsafe(
        AUDIO_CHUNK_HEADER_BYTES + end - start,
      );
      fragment[0] = AUDIO_OUT_CHUNK_FRAME_TYPE;
      fragment.writeUInt32BE(messageId, 1);
      fragment.writeUInt16BE(index, 5);
      fragment.writeUInt16BE(totalChunks, 7);
      audio.copy(fragment, AUDIO_CHUNK_HEADER_BYTES, start, end);
      sendDataChannelMessage(bridge, { data: fragment, binary: true });
    }
    return;
  }

  if (!bridge.dataChannel || bridge.dataChannel.readyState !== "open") {
    if (bridge.pendingAiMessages.length >= MAX_QUEUED_MESSAGES) {
      console.warn("[Interview transport] AI message queue limit reached", {
        sessionId: bridge.sessionId,
        peerId: bridge.peerId,
        queue: "ai_to_browser",
        maxQueuedMessages: MAX_QUEUED_MESSAGES,
      });
      bridge.pendingAiMessages.shift();
    }
    bridge.pendingAiMessages.push(message);
    return;
  }

  bridge.dataChannel.send(message.data);
}

function forwardAiMessage(
  bridge: PeerBridge,
  data: RawData,
  isBinary: boolean,
) {
  if (isBinary) {
    const binary = Array.isArray(data)
      ? Buffer.concat(data)
      : Buffer.isBuffer(data)
        ? data
        : Buffer.from(data);
    sendDataChannelMessage(bridge, { data: binary, binary: true });
    return;
  }

  const text = data.toString();
  let event: {
    type?: string;
    state?: string;
    idx?: number;
    role?: string;
    text?: string;
  } | null = null;
  try {
    event = JSON.parse(text);
  } catch {
    // Non-JSON AI messages are still relayed to the browser.
  }

  if (event?.type) {
    logTransportEvent("ai_event_received", bridge, {
      type: event.type,
      ...(event.state ? { state: event.state } : {}),
      ...(event.type === "ended" ? { reason: (event as { reason?: string }).reason } : {}),
      ...(event.type === "persist_turn"
        ? {
            turnIndex: event.idx,
            role: event.role,
            textLength: event.text?.length ?? 0,
          }
        : {}),
    });
  }

  if (
    event?.type === "state_change" &&
    event.state === "thinking" &&
    !bridge.interviewBegan
  ) {
    bridge.interviewBegan = true;
    enqueuePersistence(bridge, async () => {
      // The duration clock starts when the candidate begins, not when setup or
      // repository preparation created the session. A reconnect must never
      // reset this timestamp, so only the initial created -> in_progress
      // transition is allowed to write it.
      await Client.interviewSession.updateMany({
        where: { id: bridge.sessionId, status: "created" },
        data: { status: "in_progress", startedAt: new Date() },
      });
    });
  }

  if (
    event?.type === "persist_turn" &&
    Number.isInteger(event.idx) &&
    (event.role === "user" || event.role === "agent") &&
    typeof event.text === "string"
  ) {
    enqueuePersistence(bridge, async () => {
      await Client.interviewTurn.create({
        data: {
          sessionId: bridge.sessionId,
          idx: event!.idx!,
          role: event!.role as "user" | "agent",
          text: event!.text!,
          tsMs: BigInt(Date.now()),
        },
      });
      await cacheInterviewRecoveryTurn(bridge.sessionId, {
        idx: event!.idx!,
        role: event!.role as "agent" | "user",
        text: event!.text!,
      });
    });
  }

  if (event?.type === "ended") {
    bridge.ended = true;
    enqueuePersistence(bridge, async () => {
      await Client.interviewSession.update({
        where: { id: bridge.sessionId },
        data: { status: "completed", endedAt: new Date() },
      });
      await deleteInterviewRecoverySnapshot(bridge.sessionId);
      await deleteInterviewGithubPreparation(bridge.sessionId);
    });
  }

  if (!event?.type?.startsWith("persist_")) {
    sendDataChannelMessage(bridge, { data: text, binary: false });
  }
}

function sendToAi(bridge: PeerBridge, message: QueuedMessage) {
  if (bridge.aiSocket?.readyState === WebSocket.OPEN) {
    bridge.aiSocket.send(message.data, { binary: message.binary });
    return;
  }

  if (bridge.pendingClientMessages.length >= MAX_QUEUED_MESSAGES) {
    bridge.pendingClientMessages.shift();
  }
  bridge.pendingClientMessages.push(message);
}

function connectAiSocket(
  bridge: PeerBridge,
  session: InterviewSessionInit,
  previousPersistence: Promise<void>,
) {
  const aiEngineBaseUrl = (
    process.env.AI_ENGINE_WS_URL ?? "ws://127.0.0.1:8000/interview/ws"
  ).replace(/\/$/, "");
  const aiSocket = new WebSocket(
    `${aiEngineBaseUrl}/${encodeURIComponent(bridge.sessionId)}`,
    {
      headers: process.env.WORKER_SECRET
        ? { "x-worker-secret": process.env.WORKER_SECRET }
        : {},
    },
  );
  bridge.aiSocket = aiSocket;
  logTransportEvent("ai_socket_connecting", bridge, {
    endpointConfigured: Boolean(process.env.AI_ENGINE_WS_URL),
  });

  aiSocket.on("open", () => {
    logTransportEvent("ai_socket_open", bridge);
    void (async () => {
      logTransportEvent("ai_init_preparation_started", bridge);
      await previousPersistence;
      const preparedContext = await getPreparedStandardInterviewContext(
        bridge.sessionId,
      );
      const aiPreparedContext = preparedContext
        ? Object.fromEntries(
            Object.entries(preparedContext).filter(([key]) => key !== "githubUsername"),
          ) as typeof preparedContext
        : null;
      const recovery = await getInterviewRecoverySnapshot(
        bridge.sessionId,
        aiPreparedContext as Prisma.JsonObject | undefined,
      );
      if (bridge.closing || bridge.aiSocket !== aiSocket) {
        aiSocket.close();
        return;
      }

      const initPayload = buildAiInitPayload(session, recovery, aiPreparedContext);
      aiSocket.send(JSON.stringify(initPayload));
      const resumeState = initPayload.resume_state;
      logTransportEvent("ai_init_sent", bridge, {
        mode: initPayload.context.mode,
        isReconnect: resumeState?.is_reconnect ?? false,
        resumeTurnCount: resumeState?.turns.length ?? 0,
        remainingSeconds: resumeState?.remaining_seconds ?? null,
        contextSource: recovery?.contextCached
          ? "recovery_cache"
          : preparedContext
            ? "prepared_standard_context"
            : "session_record",
      });
      if (session.interviewMode === "project") {
        const project = session.projectContext;
        const repositoryId =
          isJsonObject(project) && typeof project.repository_id === "number"
            ? project.repository_id
            : "unknown";
        const commitSha =
          isJsonObject(project) && typeof project.commit_sha === "string"
            ? project.commit_sha.slice(0, 12)
            : "unknown";
        console.info(
          `Project interview context handed to AI service | session_id=${bridge.sessionId} | repository_id=${repositoryId} | commit_ref=${commitSha} | resume_turns=${recovery?.turns.length ?? 0}`,
        );
      }
      if (preparedContext) {
        if (recovery?.contextCached) {
          console.info(
            `Prepared interview context attached and promoted to recovery cache | session_id=${bridge.sessionId} | github_projects=${preparedContext.github_projects.length}`,
          );
          await deleteInterviewGithubPreparation(bridge.sessionId);
        } else {
          console.warn(
            `Prepared interview context remains cached for reconnect | session_id=${bridge.sessionId} | reason=recovery_cache_unavailable`,
          );
        }
      }
      const queuedClientMessages = bridge.pendingClientMessages.splice(0);
      for (const queued of queuedClientMessages) {
        aiSocket.send(queued.data, { binary: queued.binary });
      }
      logTransportEvent("ai_init_ready_for_messages", bridge, {
        flushedQueuedMessages: queuedClientMessages.length,
      });
    })().catch((error) => {
      console.error("[Interview transport] Could not prepare AI init state", {
        sessionId: bridge.sessionId,
        peerId: bridge.peerId,
        errorName: error instanceof Error ? error.name : "UnknownError",
        error: error instanceof Error ? error.message : String(error),
      });
      sendDataChannelMessage(bridge, {
        data: JSON.stringify({
          type: "error",
          detail: "The interview could not restore its saved progress.",
        }),
        binary: false,
      });
      aiSocket.close();
    });
  });

  aiSocket.on("message", (data, isBinary) => {
    forwardAiMessage(bridge, data, isBinary);
  });

  aiSocket.on("error", (error) => {
    console.error("[Interview transport] AI WebSocket error", {
      sessionId: bridge.sessionId,
      peerId: bridge.peerId,
      errorName: error.name,
      error: error.message,
      socketState: aiSocket.readyState,
      peerState: bridge.peer.connectionState,
      iceState: bridge.peer.iceConnectionState,
      dataChannelState: bridge.dataChannel?.readyState ?? "not-created",
    });
  });

  aiSocket.on("close", (code, reason) => {
    console.warn(
      `AI interview socket closed for session ${bridge.sessionId}: ` +
        `code=${code}, reason=${reason.toString() || "<empty>"}, ` +
        `ended=${bridge.ended}, closing=${bridge.closing}, ` +
        `peer_id=${bridge.peerId}, peer=${bridge.peer.connectionState}, ` +
        `ice=${bridge.peer.iceConnectionState}, ` +
        `data_channel=${bridge.dataChannel?.readyState ?? "not-created"}`,
    );
    if (!bridge.ended && !bridge.closing) {
      sendDataChannelMessage(bridge, {
        data: JSON.stringify({
          type: "error",
          detail: "The AI interview connection closed unexpectedly.",
        }),
        binary: false,
      });
      setTimeout(
        () =>
          void destroyBranch(
            bridge.sessionId,
            bridge.peerId,
            "ai-websocket-closed",
          ),
        1000,
      );
    }
  });
}

function forwardOpusPacket(
  bridge: PeerBridge,
  packet: Buffer,
  sequenceNumber: number,
  timestamp: number,
) {
  const framedPacket = Buffer.allocUnsafe(
    OPUS_FRAME_HEADER_BYTES + packet.length,
  );
  framedPacket[0] = 0x03; // AUDIO_OPUS_IN
  framedPacket.writeUInt16BE(sequenceNumber, 1);
  framedPacket.writeUInt32BE(timestamp >>> 0, 3);
  packet.copy(framedPacket, OPUS_FRAME_HEADER_BYTES);
  sendToAi(bridge, { data: framedPacket, binary: true });
}

function attachRemoteAudioTrack(
  bridge: PeerBridge,
  track: import("werift").MediaStreamTrack,
) {
  if (track.kind !== "audio") return;
  const codec = track.codec?.mimeType?.toLowerCase();
  if (codec && codec !== "audio/opus") {
    console.error(
      `Unsupported interview audio codec for ${bridge.sessionId}: ${codec}`,
    );
    return;
  }

  track.onReceiveRtp.subscribe((packet) => {
    if (bridge.closing || bridge.ended) return;
    forwardOpusPacket(
      bridge,
      packet.payload,
      packet.header.sequenceNumber,
      packet.header.timestamp,
    );
  });
}

function attachDataChannel(bridge: PeerBridge, channel: RTCDataChannel) {
  bridge.dataChannel = channel;

  channel.onopen = () => {
    logTransportEvent("data_channel_open", bridge, {
      label: channel.label,
      peerState: bridge.peer.connectionState,
      iceState: bridge.peer.iceConnectionState,
      queuedAiMessages: bridge.pendingAiMessages.length,
    });
    for (const queued of bridge.pendingAiMessages.splice(0)) {
      channel.send(queued.data);
    }
  };

  logTransportEvent("data_channel_received", bridge, {
    label: channel.label,
    channelState: channel.readyState,
  });

  channel.onmessage = (event: {
    data: string | Buffer | ArrayBufferView | ArrayBuffer;
  }) => {
    const payload = event.data;
    if (typeof payload === "string") {
      try {
        const control = JSON.parse(payload) as { type?: string };
        if (["start_interview", "stop", "agent_playback_complete"].includes(control.type ?? "")) {
          logTransportEvent("browser_control_received", bridge, {
            type: control.type,
          });
        }
      } catch {
        // Client text is still forwarded; message contents are never logged.
      }
      sendToAi(bridge, { data: payload, binary: false });
      return;
    }

    const buffer = Buffer.isBuffer(payload)
      ? payload
      : ArrayBuffer.isView(payload)
        ? Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength)
        : Buffer.from(payload as ArrayBuffer);
    sendToAi(bridge, { data: buffer, binary: true });
  };

  channel.onclose = () => {
    console.warn("[Interview transport] DataChannel closed", {
      sessionId: bridge.sessionId,
      peerId: bridge.peerId,
      label: channel.label,
      channelState: channel.readyState,
      peerState: bridge.peer.connectionState,
      iceState: bridge.peer.iceConnectionState,
      sctpState:
        bridge.peer.sctpTransport?.sctp.associationState ?? "unavailable",
      closing: bridge.closing,
    });
    void destroyBranch(bridge.sessionId, bridge.peerId, "data-channel-closed");
  };
  channel.onerror = (error) => {
    console.error("[Interview transport] DataChannel error", {
      sessionId: bridge.sessionId,
      peerId: bridge.peerId,
      label: channel.label,
      channelState: channel.readyState,
      peerState: bridge.peer.connectionState,
      iceState: bridge.peer.iceConnectionState,
      error: error instanceof Error ? error.message : String(error),
    });
  };
}

function createAndRegisterBridge(
  sessionId: string,
  peerId: string,
  session: InterviewSessionInit,
  previousPersistence: Promise<void> = Promise.resolve(),
): PeerBridge {
  const iceServers = getInterviewIceServers();
  const peer = new RTCPeerConnection({ iceServers });

  const bridge: PeerBridge = {
    sessionId,
    peer,
    aiSocket: null,
    dataChannel: null,
    peerId,
    remoteDescriptionSet: false,
    pendingRemoteCandidates: [],
    pendingAiMessages: [],
    pendingClientMessages: [],
    persistenceQueue: Promise.resolve(),
    started: true,
    interviewBegan: false,
    ended: false,
    closing: false,
  };

  bridgeBySession.set(sessionId, bridge);
  logTransportEvent("peer_created", bridge, {
    iceServerCount: iceServers.length,
    interviewMode: session.interviewMode ?? "standard",
  });
  connectAiSocket(bridge, session, previousPersistence);

  peer.onicecandidate = (event) => {
    if (!event.candidate) return;

    storeWebRTCSignal(sessionId, peerId, "candidate", {
      candidate: event.candidate.toJSON(),
    });
  };

  peer.ondatachannel = (event) => {
    attachDataChannel(bridge, event.channel);
  };

  peer.ontrack = (event) => {
    attachRemoteAudioTrack(bridge, event.track);
  };

  peer.connectionStateChange.subscribe((state) => {
    logTransportEvent("peer_state_changed", bridge, {
      peerState: state,
      iceState: peer.iceConnectionState,
      signalingState: peer.signalingState,
      dataChannelState: bridge.dataChannel?.readyState ?? "not-created",
    });
    if (state === "failed" || state === "closed") {
      console.error(
        `WebRTC peer ended for session ${sessionId}: connection=${state}, ` +
          `ice=${peer.iceConnectionState}, signaling=${peer.signalingState}, ` +
          `dataChannel=${bridge.dataChannel?.readyState ?? "not-opened"}`,
      );

      void destroyBranch(sessionId, bridge.peerId, `peer-state-${state}`);
    }
  });

  peer.iceConnectionStateChange.subscribe((state) => {
    logTransportEvent("ice_state_changed", bridge, {
      iceState: state,
      peerState: peer.connectionState,
      signalingState: peer.signalingState,
    });
  });

  return bridge;
}

export async function handleWebRTCSignal(
  sessionId: string,
  peerId: string,
  type: "offer" | "answer" | "candidate",
  payload: Record<string, unknown> | null,
  session: InterviewSessionInit,
) {
  logTransportEvent("signal_received", { sessionId, peerId }, { type });
  let bridge = bridgeBySession.get(sessionId);

  if (!bridge) {
    logTransportEvent("creating_peer_for_signal", { sessionId, peerId }, { type });
    bridge = createAndRegisterBridge(sessionId, peerId, session);
  }

  if (bridge && bridge.peerId !== peerId) {
    const oldBridge = bridge;
    logTransportEvent("peer_replacement_started", { sessionId, peerId }, {
      previousPeerId: oldBridge.peerId,
      signalType: type,
    });
    const previousPersistence = oldBridge.persistenceQueue;
    // Removes the old bridge from bridgeBySession synchronously and closes
    // its transport. The peerId guard prevents stale cleanup from deleting
    // a newer bridge later.
    void destroyBranch(sessionId, oldBridge.peerId, "replaced-by-new-peer");

    bridge = createAndRegisterBridge(
      sessionId,
      peerId,
      session,
      previousPersistence,
    );
  }

  if (type === "offer") {
    const sdp = payload?.sdp;
    if (typeof sdp !== "string")
      throw new Error("WebRTC offer is missing SDP.");

    bridge.started = true;
    logTransportEvent("remote_offer_applying", bridge, {
      sdpLength: sdp.length,
    });
    await bridge.peer.setRemoteDescription(
      new RTCSessionDescription(sdp, "offer"),
    );
    bridge.remoteDescriptionSet = true;

    for (const candidate of bridge.pendingRemoteCandidates.splice(0)) {
      await bridge.peer.addIceCandidate(new RTCIceCandidate(candidate));
    }

    const answer = await bridge.peer.createAnswer();
    await bridge.peer.setLocalDescription(answer);
    storeWebRTCSignal(sessionId, peerId, "answer", {
      sdp: answer.sdp,
      type: answer.type,
    });
    logTransportEvent("answer_created", bridge, {
      signalingState: bridge.peer.signalingState,
      iceGatheringState: bridge.peer.iceGatheringState,
    });
    return;
  }

  if (type === "candidate") {
    const candidate = payload?.candidate as RTCIceCandidateInit | undefined;
    if (!candidate) return;
    const candidateLine = candidate.candidate ?? "";
    const candidateType = candidateLine.match(/\styp\s+([a-z]+)/i)?.[1] ?? "unknown";
    const candidateProtocol =
      candidateLine.match(/^\S+\s+\d+\s+(\S+)/i)?.[1] ?? "unknown";

    if (bridge.remoteDescriptionSet) {
      await bridge.peer.addIceCandidate(new RTCIceCandidate(candidate));
    } else {
      bridge.pendingRemoteCandidates.push(candidate);
    }
    logTransportEvent("remote_candidate_processed", bridge, {
      candidateType,
      protocol: candidateProtocol,
      queuedUntilRemoteDescription: !bridge.remoteDescriptionSet,
      pendingCandidateCount: bridge.pendingRemoteCandidates.length,
    });
    return;
  }

  if (type === "answer") {
    const sdp = payload?.sdp;
    if (typeof sdp === "string") {
      await bridge.peer.setRemoteDescription(
        new RTCSessionDescription(sdp, "answer"),
      );
      logTransportEvent("remote_answer_applied", bridge, {
        signalingState: bridge.peer.signalingState,
      });
    }
  }
}

export function destroyBranch(
  sessionId: string,
  peerId?: string,
  reason = "unspecified",
): Promise<void> {
  const bridge = bridgeBySession.get(sessionId);
  if (!bridge || bridge.closing || (peerId && bridge.peerId !== peerId)) {
    console.info("[Interview transport] Teardown ignored for stale or missing peer", {
      sessionId,
      requestedPeerId: peerId ?? null,
      activePeerId: bridge?.peerId ?? null,
      activePeerClosing: bridge?.closing ?? null,
      reason,
    });
    return Promise.resolve();
  }

  console.warn(
    `Destroying WebRTC peer for session ${sessionId}: reason=${reason}, ` +
      `peer=${bridge.peer.connectionState}, ice=${bridge.peer.iceConnectionState}, ` +
      `dataChannel=${bridge.dataChannel?.readyState ?? "not-created"}, ` +
      `aiSocket=${bridge.aiSocket?.readyState ?? "not-created"}, peer_id=${bridge.peerId}`,
  );
  bridge.closing = true;
  bridgeBySession.delete(sessionId);
  clearWebRTCSignals(sessionId, bridge.peerId);
  if (bridge.dataChannel?.readyState === "open") bridge.dataChannel.close();
  if (bridge.peer.connectionState !== "closed") bridge.peer.close();
  if (
    bridge.aiSocket &&
    (bridge.aiSocket.readyState === WebSocket.OPEN ||
      bridge.aiSocket.readyState === WebSocket.CONNECTING)
  ) {
    bridge.aiSocket.close();
  }

  return bridge.persistenceQueue.catch((error) =>
    console.error(`Interview persistence failed for ${sessionId}:`, error),
  );
}

export async function destroyAllBranches(reason: string): Promise<void> {
  await Promise.all(
    [...bridgeBySession.keys()].map((sessionId) =>
      destroyBranch(sessionId, undefined, reason),
    ),
  );
}
