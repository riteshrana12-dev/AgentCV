import type { Request, Response } from "express";
import { z } from "zod";
import {
  consumeGitHubOAuthState,
  createGitHubAuthorizationUrl,
  disconnectGitHubAccount,
  getGitHubConnectionStatus,
  linkGitHubAccountToUser,
} from "../services/githubConnection.service";
import { clearGitHubRepositoryCache } from "../services/githubRepository.service";
import { clearUserProjectContextCache } from "../services/projectInterviewContext.service";
import { clearUserPreparedProjectContexts } from "../services/projectInterviewPreparedContext.service";

const callbackQuerySchema = z.object({
  state: z.string().min(40).max(100),
  code: z.string().min(1).max(500).optional(),
  error: z.string().max(100).optional(),
});

function projectRedirect(result: "connected" | "cancelled" | "already-linked" | "error") {
  const frontendOrigin = process.env.FRONTEND_ORIGIN?.split(",")[0]?.trim();
  if (!frontendOrigin) return "/";
  const destination = new URL("/mock-interview/project", frontendOrigin);
  destination.searchParams.set("github", result);
  return destination.toString();
}

export async function beginGitHubConnection(req: Request, res: Response) {
  try {
    const authorizationUrl = await createGitHubAuthorizationUrl(req.userId!);
    return res.redirect(302, authorizationUrl);
  } catch (error) {
    console.error("Could not begin GitHub account connection:", error);
    return res.status(503).json({
      message: "GitHub connection is not available right now.",
    });
  }
}

export async function finishGitHubConnection(req: Request, res: Response) {
  const parsed = callbackQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.redirect(303, projectRedirect("error"));
  }

  try {
    const stateIsValid = await consumeGitHubOAuthState(
      parsed.data.state,
      req.userId!,
    );
    if (!stateIsValid) {
      return res.redirect(303, projectRedirect("error"));
    }
    if (parsed.data.error || !parsed.data.code) {
      return res.redirect(303, projectRedirect("cancelled"));
    }

    await linkGitHubAccountToUser(
      req.userId!,
      parsed.data.code,
      parsed.data.state,
    );
    await clearGitHubRepositoryCache(req.userId!);
    await clearUserProjectContextCache(req.userId!);
    await clearUserPreparedProjectContexts(req.userId!);
    return res.redirect(303, projectRedirect("connected"));
  } catch (error) {
    const message = error instanceof Error ? error.message : "GitHub connection failed.";
    if (message.includes("already connected to another AgentCV account")) {
      console.warn("GitHub account link rejected because the identity is already linked.");
      return res.redirect(303, projectRedirect("already-linked"));
    }
    console.error("Could not complete GitHub account connection:", error);
    return res.redirect(303, projectRedirect("error"));
  }
}

export async function getGitHubStatus(req: Request, res: Response) {
  try {
    const status = await getGitHubConnectionStatus(req.userId!);
    return res.status(200).json({ github: status });
  } catch (error) {
    console.error("Could not read GitHub connection status:", error);
    return res.status(503).json({ message: "GitHub connection status is unavailable." });
  }
}

export async function disconnectGitHub(req: Request, res: Response) {
  try {
    const result = await disconnectGitHubAccount(req.userId!);
    await clearGitHubRepositoryCache(req.userId!);
    await clearUserProjectContextCache(req.userId!);
    await clearUserPreparedProjectContexts(req.userId!);
    return res.status(200).json(result);
  } catch (error) {
    console.error("Could not disconnect GitHub account:", error);
    return res.status(503).json({ message: "Could not remove the GitHub connection." });
  }
}
