export type WebRTCSignalType = "offer" | "answer" | "candidate";

export type WebRTCSignalEntry = {
  peerId: string;
  type: WebRTCSignalType;
  payload: Record<string, unknown> | null;
  createdAt: number;
};

const signalStore = new Map<string, WebRTCSignalEntry[]>();

export function storeWebRTCSignal(
  sessionId: string,
  peerId: string,
  type: WebRTCSignalType,
  payload: Record<string, unknown> | null,
) {
  const sessionSignals = signalStore.get(sessionId) ?? [];
  const duplicateCandidate =
    type === "candidate" &&
    sessionSignals.some(
      (entry) =>
        entry.peerId === peerId &&
        entry.type === type &&
        JSON.stringify(entry.payload) === JSON.stringify(payload),
    );
  if (duplicateCandidate) return sessionSignals;

  const nextSignals =
    type === "candidate"
      ? [...sessionSignals]
      : sessionSignals.filter(
          (entry) => !(entry.peerId === peerId && entry.type === type),
        );

  nextSignals.push({
    peerId,
    type,
    payload,
    createdAt: Date.now(),
  });

  signalStore.set(sessionId, nextSignals);
  return nextSignals;
}

export function getWebRTCSignals(sessionId: string, peerId?: string) {
  const sessionSignals = signalStore.get(sessionId) ?? [];
  if (!peerId) {
    return sessionSignals;
  }

  // Signals stored with this peerId are backend replies addressed to that peer.
  return sessionSignals.filter((entry) => entry.peerId === peerId);
}

export function clearWebRTCSignals(sessionId: string, peerId?: string) {
  const sessionSignals = signalStore.get(sessionId) ?? [];
  if (!peerId) {
    signalStore.delete(sessionId);
    return;
  }

  const nextSignals = sessionSignals.filter((entry) => entry.peerId !== peerId);

  if (!nextSignals.length) {
    signalStore.delete(sessionId);
    return;
  }

  signalStore.set(sessionId, nextSignals);
}
