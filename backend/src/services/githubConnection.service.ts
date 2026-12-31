import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import Client from "../config/prismaClient";

const STATE_TTL_MS = 10 * 60 * 1000;
const GITHUB_API_VERSION = "2022-11-28";

function requiredEnv(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

function hashState(state: string) {
  return createHash("sha256").update(state).digest("hex");
}

function encryptionKey() {
  const encoded = requiredEnv("GITHUB_TOKEN_ENCRYPTION_KEY");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error("GITHUB_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  }
  return key;
}

function encryptToken(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((part) => part.toString("base64url"))
    .join(".");
}

function decryptToken(value: string) {
  const [ivText, tagText, encryptedText, extra] = value.split(".");
  if (!ivText || !tagText || !encryptedText || extra) {
    throw new Error("Stored GitHub credentials have an invalid format.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(ivText, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export async function createGitHubAuthorizationUrl(userId: string) {
  const state = randomBytes(32).toString("base64url");
  await Client.gitHubOAuthState.deleteMany({
    where: { OR: [{ expiresAt: { lte: new Date() } }, { consumedAt: { not: null } }] },
  });
  await Client.gitHubOAuthState.create({
    data: {
      stateHash: hashState(state),
      userId,
      expiresAt: new Date(Date.now() + STATE_TTL_MS),
    },
  });

  const url = new URL("https://github.com/login/oauth/authorize");
  url.searchParams.set("client_id", requiredEnv("GITHUB_APP_CLIENT_ID"));
  url.searchParams.set("redirect_uri", requiredEnv("GITHUB_APP_CALLBACK_URL"));
  url.searchParams.set("state", state);
  url.searchParams.set("allow_signup", "false");
  return url.toString();
}

type GitHubTokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
  error?: string;
};

async function exchangeAuthorizationCode(code: string, state: string) {
  const body = new URLSearchParams({
    client_id: requiredEnv("GITHUB_APP_CLIENT_ID"),
    client_secret: requiredEnv("GITHUB_APP_CLIENT_SECRET"),
    code,
    redirect_uri: requiredEnv("GITHUB_APP_CALLBACK_URL"),
    state,
  });
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const payload = (await response.json()) as GitHubTokenResponse;
  if (!response.ok || payload.error || !payload.access_token) {
    throw new Error("GitHub authorization could not be exchanged.");
  }
  return payload;
}

async function refreshGitHubToken(refreshToken: string) {
  const body = new URLSearchParams({
    client_id: requiredEnv("GITHUB_APP_CLIENT_ID"),
    client_secret: requiredEnv("GITHUB_APP_CLIENT_SECRET"),
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  const response = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json" },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  const payload = (await response.json()) as GitHubTokenResponse;
  // GitHub's bad_refresh_token response means the user must authorize again.
  // Network, provider, and configuration errors should remain retryable.
  if (payload.error === "bad_refresh_token") return null;
  if (!response.ok || payload.error || !payload.access_token) {
    throw new Error("GitHub token refresh is temporarily unavailable.");
  }
  return payload;
}

async function fetchGitHubIdentity(accessToken: string) {
  const response = await fetch("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${accessToken}`,
      "X-GitHub-Api-Version": GITHUB_API_VERSION,
      "User-Agent": "AgentCV",
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("GitHub identity could not be verified.");
  const identity = (await response.json()) as { id?: number; login?: string };
  if (!Number.isSafeInteger(identity.id) || !identity.login) {
    throw new Error("GitHub returned an incomplete account identity.");
  }
  return { id: String(identity.id), username: identity.login };
}

export async function consumeGitHubOAuthState(state: string, userId: string) {
  const now = new Date();
  const result = await Client.gitHubOAuthState.updateMany({
    where: {
      stateHash: hashState(state),
      userId,
      consumedAt: null,
      expiresAt: { gt: now },
    },
    data: { consumedAt: now },
  });
  return result.count === 1;
}

export async function linkGitHubAccountToUser(
  userId: string,
  code: string,
  state: string,
) {
  const token = await exchangeAuthorizationCode(code, state);
  const identity = await fetchGitHubIdentity(token.access_token!);
  const linkedElsewhere = await Client.gitHubConnection.findUnique({
    where: { githubUserId: identity.id },
    select: { userId: true },
  });
  if (linkedElsewhere && linkedElsewhere.userId !== userId) {
    throw new Error("This GitHub account is already connected to another AgentCV account.");
  }

  const now = Date.now();
  const connectionData = {
    githubUserId: identity.id,
    githubUsername: identity.username,
    encryptedAccessToken: encryptToken(token.access_token!),
    encryptedRefreshToken: token.refresh_token ? encryptToken(token.refresh_token) : null,
    accessTokenExpiresAt: token.expires_in ? new Date(now + token.expires_in * 1000) : null,
    refreshTokenExpiresAt: token.refresh_token_expires_in
      ? new Date(now + token.refresh_token_expires_in * 1000)
      : null,
  };

  await Client.$transaction(async (transaction) => {
    const concurrentLink = await transaction.gitHubConnection.findUnique({
      where: { githubUserId: identity.id },
      select: { userId: true },
    });
    if (concurrentLink && concurrentLink.userId !== userId) {
      throw new Error("This GitHub account is already connected to another AgentCV account.");
    }
    await transaction.gitHubConnection.upsert({
      where: { userId },
      create: { userId, ...connectionData },
      update: connectionData,
    });
    await transaction.user.update({
      where: { id: userId },
      data: { gitHubUsername: identity.username },
    });
  });
  return { username: identity.username };
}

export async function getGitHubConnectionStatus(userId: string) {
  const connection = await Client.gitHubConnection.findUnique({
    where: { userId },
    select: {
      githubUsername: true,
      accessTokenExpiresAt: true,
      refreshTokenExpiresAt: true,
      connectedAt: true,
      encryptedRefreshToken: true,
    },
  });
  if (!connection) return { connected: false };

  const accessExpired = Boolean(
    connection.accessTokenExpiresAt && connection.accessTokenExpiresAt <= new Date(),
  );
  const refreshExpired = Boolean(
    connection.refreshTokenExpiresAt && connection.refreshTokenExpiresAt <= new Date(),
  );
  const canRefresh = Boolean(connection.encryptedRefreshToken && !refreshExpired);
  return {
    connected: !accessExpired || canRefresh,
    username: connection.githubUsername,
    connectedAt: connection.connectedAt,
    accessTokenExpiresAt: connection.accessTokenExpiresAt,
    needsReconnect: accessExpired && !canRefresh,
  };
}

export type UsableGitHubConnection = {
  userId: string;
  accessToken: string;
  githubUserId: string;
  githubUsername: string;
};

async function markStoredConnectionNeedsReconnect(
  connection: { id: string; encryptedAccessToken: string },
) {
  await Client.gitHubConnection.updateMany({
    where: {
      id: connection.id,
      encryptedAccessToken: connection.encryptedAccessToken,
    },
    data: {
      accessTokenExpiresAt: new Date(0),
      encryptedRefreshToken: null,
      refreshTokenExpiresAt: new Date(0),
    },
  });
}

function usableConnection(
  userId: string,
  connection: {
    encryptedAccessToken: string;
    githubUserId: string;
    githubUsername: string;
  },
  accessToken: string,
): UsableGitHubConnection {
  return {
    userId,
    accessToken,
    githubUserId: connection.githubUserId,
    githubUsername: connection.githubUsername,
  };
}

/** Mark only the rejected credential as unusable; a newer relink stays intact. */
export async function markGitHubTokenRejected(
  userId: string,
  rejectedAccessToken: string,
) {
  const connection = await Client.gitHubConnection.findUnique({
    where: { userId },
  });
  if (!connection) return;

  try {
    if (decryptToken(connection.encryptedAccessToken) !== rejectedAccessToken) return;
  } catch {
    return;
  }

  await Client.gitHubConnection.updateMany({
    where: {
      id: connection.id,
      encryptedAccessToken: connection.encryptedAccessToken,
    },
    data: {
      accessTokenExpiresAt: new Date(0),
      encryptedRefreshToken: null,
      refreshTokenExpiresAt: new Date(0),
    },
  });
}

/** Try one refresh after GitHub rejects an access token before asking the user to reconnect. */
export async function refreshGitHubAccessAfterUnauthorized(
  userId: string,
  rejectedAccessToken: string,
) {
  const connection = await Client.gitHubConnection.findUnique({ where: { userId } });
  if (!connection) return null;

  try {
    const currentToken = decryptToken(connection.encryptedAccessToken);
    if (currentToken !== rejectedAccessToken) {
      return getUsableGitHubAccessToken(userId);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) throw error;
    await markStoredConnectionNeedsReconnect(connection);
    return null;
  }

  await Client.gitHubConnection.updateMany({
    where: {
      id: connection.id,
      encryptedAccessToken: connection.encryptedAccessToken,
    },
    // Preserve the refresh credential for the single recovery attempt below.
    data: { accessTokenExpiresAt: new Date(0) },
  });
  return getUsableGitHubAccessToken(userId);
}

export async function getUsableGitHubAccessToken(
  userId: string,
): Promise<UsableGitHubConnection | null> {
  const connection = await Client.gitHubConnection.findUnique({ where: { userId } });
  if (!connection) return null;
  if (!connection.accessTokenExpiresAt || connection.accessTokenExpiresAt > new Date()) {
    try {
      return usableConnection(
        userId,
        connection,
        decryptToken(connection.encryptedAccessToken),
      );
    } catch (error) {
      if (error instanceof Error && error.message.includes("not configured")) throw error;
      await markStoredConnectionNeedsReconnect(connection);
      return null;
    }
  }

  if (
    !connection.encryptedRefreshToken ||
    (connection.refreshTokenExpiresAt && connection.refreshTokenExpiresAt <= new Date())
  ) return null;

  let refreshToken: string;
  try {
    refreshToken = decryptToken(connection.encryptedRefreshToken);
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) throw error;
    await markStoredConnectionNeedsReconnect(connection);
    return null;
  }
  const refreshed = await refreshGitHubToken(refreshToken);
  if (!refreshed?.access_token) {
    const invalidated = await Client.gitHubConnection.updateMany({
      where: {
        id: connection.id,
        encryptedAccessToken: connection.encryptedAccessToken,
        encryptedRefreshToken: connection.encryptedRefreshToken,
      },
      data: {
        accessTokenExpiresAt: new Date(0),
        encryptedRefreshToken: null,
        refreshTokenExpiresAt: new Date(0),
      },
    });
    if (invalidated.count === 0) {
      // Another request may have refreshed and rotated this token concurrently.
      const latest = await Client.gitHubConnection.findUnique({ where: { userId } });
      if (latest && (!latest.accessTokenExpiresAt || latest.accessTokenExpiresAt > new Date())) {
        try {
          return usableConnection(userId, latest, decryptToken(latest.encryptedAccessToken));
        } catch {
          return null;
        }
      }
    }
    return null;
  }
  const updated = await Client.gitHubConnection.updateMany({
    where: { id: connection.id, encryptedRefreshToken: connection.encryptedRefreshToken },
    data: {
      encryptedAccessToken: encryptToken(refreshed.access_token!),
      encryptedRefreshToken: refreshed.refresh_token
        ? encryptToken(refreshed.refresh_token)
        : connection.encryptedRefreshToken,
      accessTokenExpiresAt: refreshed.expires_in
        ? new Date(Date.now() + refreshed.expires_in * 1000)
        : null,
      refreshTokenExpiresAt: refreshed.refresh_token_expires_in
        ? new Date(Date.now() + refreshed.refresh_token_expires_in * 1000)
        : connection.refreshTokenExpiresAt,
    },
  });
  if (updated.count === 0) {
    const latest = await Client.gitHubConnection.findUnique({ where: { userId } });
    if (!latest || (latest.accessTokenExpiresAt && latest.accessTokenExpiresAt <= new Date())) {
      return null;
    }
    try {
      return usableConnection(
        userId,
        latest,
        decryptToken(latest.encryptedAccessToken),
      );
    } catch {
      return null;
    }
  }
  return usableConnection(userId, connection, refreshed.access_token);
}

export async function disconnectGitHubAccount(userId: string) {
  const connection = await Client.gitHubConnection.findUnique({ where: { userId } });
  if (!connection) return { disconnected: true, remotelyRevoked: false };

  let remotelyRevoked = false;
  try {
    const clientId = requiredEnv("GITHUB_APP_CLIENT_ID");
    const clientSecret = requiredEnv("GITHUB_APP_CLIENT_SECRET");
    const token = decryptToken(connection.encryptedAccessToken);
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const response = await fetch(
      `https://api.github.com/applications/${encodeURIComponent(clientId)}/grant`,
      {
        method: "DELETE",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Basic ${credentials}`,
          "X-GitHub-Api-Version": GITHUB_API_VERSION,
          "Content-Type": "application/json",
          "User-Agent": "AgentCV",
        },
        body: JSON.stringify({ access_token: token }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    remotelyRevoked = response.ok || response.status === 204;
  } catch (error) {
    console.warn("GitHub token revocation failed; removing local credentials:", error);
  }

  await Client.$transaction([
    Client.gitHubConnection.delete({ where: { userId } }),
    Client.user.update({ where: { id: userId }, data: { gitHubUsername: null } }),
  ]);
  return { disconnected: true, remotelyRevoked };
}
