import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { DecodedToken } from "../types/index";
import Client from "../config/prismaClient";

export const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const originDenied = validateRequestOrigin(req);
  if (originDenied) {
    return res.status(403).json({ message: "Request origin is not allowed." });
  }

  const token = req.cookies?.accessToken;
  if (!token) {
    return res.status(401).json({ message: "Unauthorized: No token provided" });
  }

  const accessTokenSecret = process.env.ACCESS_TOKEN_SECRET;
  if (!accessTokenSecret) {
    console.error("ACCESS_TOKEN_SECRET is not configured");
    return res.status(500).json({ message: "Authentication is unavailable." });
  }

  let decoded: DecodedToken;
  try {
    decoded = jwt.verify(token, accessTokenSecret) as DecodedToken;
  } catch {
    return res.status(401).json({ message: "Unauthorized: Invalid token" });
  }

  const userId = decoded?.userid ?? decoded?.userId ?? decoded?.sub;
  const sessionId = decoded?.sessionId;
  if (
    typeof userId !== "string" ||
    !userId ||
    typeof sessionId !== "string" ||
    !sessionId
  ) {
    return res.status(401).json({ message: "Unauthorized: Invalid token" });
  }

  try {
    const session = await Client.session.findUnique({
      where: { id: sessionId },
      select: { userId: true, revoked: true },
    });
    if (!session || session.revoked || session.userId !== userId) {
      return res.status(401).json({ message: "Your session is no longer active." });
    }
  } catch {
    return res.status(503).json({ message: "Authentication is temporarily unavailable." });
  }

  req.userId = userId;
  return next();
};

export const trustedOriginMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (validateRequestOrigin(req)) {
    return res.status(403).json({ message: "Request origin is not allowed." });
  }
  return next();
};

function validateRequestOrigin(req: Request): boolean {
  const requestOrigin = req.get("origin");
  if (!requestOrigin) return false;
  const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return !allowedOrigins.includes(requestOrigin);
}
