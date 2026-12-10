import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import { DecodedToken } from "../types/index";

export const authMiddleware = (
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
  if (typeof userId !== "string" || !userId) {
    return res.status(401).json({ message: "Unauthorized: Invalid token" });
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
