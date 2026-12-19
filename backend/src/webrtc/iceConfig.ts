import { createHmac } from "node:crypto";
import type { RTCIceServer } from "werift";

const splitUrls = (value: string | undefined) =>
  (value ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);

/**
 * Builds ICE servers for both peers. TURN uses coturn's REST shared-secret
 * authentication so the browser receives expiring credentials, not the
 * long-lived shared secret.
 */
export function getInterviewIceServers(): RTCIceServer[] {
  const stunUrls = splitUrls(
    process.env.WEBRTC_STUN_URLS ?? "stun:stun.l.google.com:19302",
  );
  const turnUrls = splitUrls(process.env.WEBRTC_TURN_URLS);
  const sharedSecret = process.env.WEBRTC_TURN_SHARED_SECRET;
  const requireTurn = process.env.REQUIRE_WEBRTC_TURN === "true";

  if (requireTurn && (!turnUrls.length || !sharedSecret)) {
    throw new Error(
      "WebRTC TURN is required but not configured. Set WEBRTC_TURN_URLS and WEBRTC_TURN_SHARED_SECRET on the Node backend.",
    );
  }

  if (turnUrls.length && !sharedSecret) {
    throw new Error(
      "WEBRTC_TURN_SHARED_SECRET is required when WEBRTC_TURN_URLS is configured.",
    );
  }

  const servers: RTCIceServer[] = [];
  if (stunUrls.length) servers.push({ urls: stunUrls });

  if (turnUrls.length && sharedSecret) {
    const ttlSeconds = Math.max(
      300,
      Number.parseInt(
        process.env.WEBRTC_TURN_CREDENTIAL_TTL_SECONDS ?? "3600",
        10,
      ) || 3600,
    );
    const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
    // Turnix's LTC/Auth Token mode expects the expiry timestamp as the username.
    const username = String(expiresAt);
    const credential = createHmac("sha1", sharedSecret)
      .update(username)
      .digest("base64");

    servers.push({ urls: turnUrls, username, credential });
  }

  return servers;
}
