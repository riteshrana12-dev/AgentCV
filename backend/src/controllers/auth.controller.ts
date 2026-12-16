import type { CookieOptions, Request, Response } from "express";
import jwt from "jsonwebtoken";
import z from "zod";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import client from "../config/prismaClient";
import supabase from "../config/supabase";

const BCRYPT_ROUNDS = 10;
const MAX_BCRYPT_PASSWORD_BYTES = 72;
const isProduction =
  process.env.NODE_ENV === "production" ||
  (process.env.FRONTEND_ORIGIN ?? "")
    .split(",")
    .some((origin) => origin.trim().startsWith("https://"));
const authCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  path: "/",
};
const ACCESS_TOKEN_TTL = "10m";
const ACCESS_COOKIE_MAX_AGE = 10 * 60 * 1000;
const REFRESH_TOKEN_TTL = "7d";
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Enter a valid email address." }));
const withinBcryptByteLimit = (password: string) =>
  Buffer.byteLength(password, "utf8") <= MAX_BCRYPT_PASSWORD_BYTES;

const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80, "Name must be 80 characters or fewer."),
  email: emailSchema,
  password: z
    .string()
    .min(8, "Password must contain at least 8 characters.")
    .refine(
      withinBcryptByteLimit,
      "Password must be no more than 72 UTF-8 bytes.",
    ),
});

const signinSchema = z.object({
  email: emailSchema,
  password: z
    .string()
    .min(1, "Enter your password.")
    .refine(
      withinBcryptByteLimit,
      "Password must be no more than 72 UTF-8 bytes.",
    ),
});

export const signup = async (req: Request, res: Response) => {
  try {
    const parsedData = signupSchema.safeParse(req.body);

    if (!parsedData.success) {
      return res.status(400).json({
        message:
          parsedData.error.issues[0]?.message ?? "Invalid signup details.",
      });
    }

    const { name, email, password } = parsedData.data;

    const existingUser = await client.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return res.status(400).json({
        message: "An account with this email already exists.",
      });
    }

    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const userCreated = await client.user.create({
      data: {
        name,
        email,
        hashedPassword,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    const session = await client.session.create({
      data: {
        userId: userCreated.id,
        ip: req.ip,
        userAgent: req.headers["user-agent"] || "unknown",
        refreshTokenHash: "",
      },
    });

    const accessToken = jwt.sign(
      {
        userid: userCreated.id,
        sessionId: session.id,
        email: userCreated.email,
      },
      process.env.ACCESS_TOKEN_SECRET as string,
      { expiresIn: ACCESS_TOKEN_TTL },
    );

    const refreshToken = jwt.sign(
      { userid: userCreated.id, sessionId: session.id },
      process.env.REFRESH_TOKEN_SECRET as string,
      { expiresIn: REFRESH_TOKEN_TTL },
    );

    const hashedRefreshToken = await bcrypt.hash(refreshToken, BCRYPT_ROUNDS);

    await client.session.update({
      where: {
        id: session.id,
      },
      data: {
        refreshTokenHash: hashedRefreshToken,
      },
    });

    res.cookie("refreshToken", refreshToken, {
      ...authCookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    res.cookie("accessToken", accessToken, {
      ...authCookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });

    if (userCreated) {
      return res.status(200).json({
        success: true,
        message: "Account created",
        userCreated: userCreated,
      });
    } else {
      return res.status(404).json({
        success: false,
        message: "Account creation failed , Please try again later",
      });
    }
  } catch (err: any) {
    console.error(
      "Email signup failed:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return res.status(500).json({
      success: false,
      message: "Could not create your account. Please try again.",
    });
  }
};

export const signin = async (req: Request, res: Response) => {
  try {
    const parsedData = signinSchema.safeParse(req.body);

    if (!parsedData.success) {
      return res.status(400).json({
        message:
          parsedData.error.issues[0]?.message ?? "Invalid sign-in details.",
      });
    }

    const { email, password } = parsedData.data;

    const checkUserExist = await client.user.findUnique({
      where: { email },
    });

    if (!checkUserExist) {
      return res.status(400).json({
        success: false,
        message: "User not Found with this email.",
      });
    }

    const verifyPassword = await bcrypt.compare(
      password,
      checkUserExist.hashedPassword,
    );

    if (!verifyPassword) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    const session = await client.session.create({
      data: {
        userId: checkUserExist.id,
        refreshTokenHash: "",
        ip: req.ip,
        userAgent: req.headers["user-agent"] || "unknown",
      },
    });

    const accessToken = jwt.sign(
      {
        userid: checkUserExist.id,
        sessionId: session.id,
        email: checkUserExist.email,
      },
      process.env.ACCESS_TOKEN_SECRET as string,
      { expiresIn: ACCESS_TOKEN_TTL },
    );

    const refreshToken = jwt.sign(
      { userid: checkUserExist.id, sessionId: session.id },
      process.env.REFRESH_TOKEN_SECRET as string,
      { expiresIn: REFRESH_TOKEN_TTL },
    );

    const refreshTokenHash = await bcrypt.hash(refreshToken, BCRYPT_ROUNDS);
    await client.session.update({
      where: { id: session.id },
      data: { refreshTokenHash },
    });

    res.cookie("accessToken", accessToken, {
      ...authCookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });

    res.cookie("refreshToken", refreshToken, {
      ...authCookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    return res.status(200).json({
      success: true,
      message: "Sign in successful",
      user: {
        id: checkUserExist.id,
        name: checkUserExist.name,
        email: checkUserExist.email,
      },
    });
  } catch (err: any) {
    console.error(
      "Email sign-in failed:",
      err instanceof Error ? err.message : "Unknown error",
    );
    return res.status(500).json({
      success: false,
      message: "Could not sign in right now. Please try again.",
    });
  }
};

export const oauthSignin = async (req: Request, res: Response) => {
  try {
    const accessToken = z.string().min(1).safeParse(req.body?.access_token);
    if (!accessToken.success) {
      return res
        .status(400)
        .json({ message: "A Supabase access token is required." });
    }

    const { data, error } = await supabase.auth.getUser(accessToken.data);
    const email = data.user?.email?.trim().toLowerCase();
    if (error || !email) {
      return res
        .status(401)
        .json({ message: "OAuth sign-in could not be verified." });
    }

    const providerName = [data.user?.user_metadata?.full_name, data.user?.user_metadata?.name]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0)
      ?.trim()
      .slice(0, 80) ?? null;

    let user = await client.user.findUnique({ where: { email } });
    if (!user) {
      const generatedPassword = randomBytes(32).toString("hex");
      user = await client.user.create({
        data: {
          name: providerName,
          email,
          hashedPassword: await bcrypt.hash(generatedPassword, 10),
        },
      });
    } else if (!user.name && providerName) {
      user = await client.user.update({
        where: { id: user.id },
        data: { name: providerName },
      });
    }

    const session = await client.session.create({
      data: {
        userId: user.id,
        refreshTokenHash: "",
        ip: req.ip,
        userAgent: req.headers["user-agent"] || "unknown",
      },
    });
    const token = jwt.sign(
      { userid: user.id, sessionId: session.id, email: user.email },
      process.env.ACCESS_TOKEN_SECRET as string,
      { expiresIn: ACCESS_TOKEN_TTL },
    );
    const refreshToken = jwt.sign(
      { userid: user.id, sessionId: session.id },
      process.env.REFRESH_TOKEN_SECRET as string,
      { expiresIn: REFRESH_TOKEN_TTL },
    );
    const refreshTokenHash = await bcrypt.hash(refreshToken, BCRYPT_ROUNDS);
    await client.session.update({
      where: { id: session.id },
      data: { refreshTokenHash },
    });
    res.cookie("accessToken", token, {
      ...authCookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });
    res.cookie("refreshToken", refreshToken, {
      ...authCookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    return res.status(200).json({
      success: true,
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: "OAuth sign-in failed.",
      error: err.message,
    });
  }
};

export const signout = async (req: Request, res: Response) => {
  try {
    const refreshToken = req.cookies?.refreshToken;
    if (typeof refreshToken === "string") {
      try {
        const decoded = jwt.verify(
          refreshToken,
          process.env.REFRESH_TOKEN_SECRET as string,
        ) as jwt.JwtPayload;
        if (typeof decoded.sessionId === "string") {
          await client.session.updateMany({
            where: { id: decoded.sessionId },
            data: { revoked: true },
          });
        }
      } catch {
        // Clear invalid or expired cookies as well.
      }
    }
    res.clearCookie("accessToken", authCookieOptions);
    res.clearCookie("refreshToken", authCookieOptions);
    res.clearCookie("token", authCookieOptions);

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err.message,
    });
  }
};

export const refreshSession = async (req: Request, res: Response) => {
  try {
    const refreshToken = req.cookies?.refreshToken;
    const refreshSecret = process.env.REFRESH_TOKEN_SECRET;
    const accessSecret = process.env.ACCESS_TOKEN_SECRET;
    if (!refreshToken || !refreshSecret || !accessSecret) {
      res.clearCookie("accessToken", authCookieOptions);
      res.clearCookie("refreshToken", authCookieOptions);
      return res
        .status(401)
        .json({ message: "Your session expired. Please sign in again." });
    }

    let decoded: jwt.JwtPayload;
    try {
      decoded = jwt.verify(refreshToken, refreshSecret) as jwt.JwtPayload;
    } catch {
      res.clearCookie("accessToken", authCookieOptions);
      res.clearCookie("refreshToken", authCookieOptions);
      return res
        .status(401)
        .json({ message: "Your session expired. Please sign in again." });
    }

    const userId = decoded.userid;
    const sessionId = decoded.sessionId;
    if (typeof userId !== "string" || typeof sessionId !== "string") {
      return res
        .status(401)
        .json({ message: "Refresh token is invalid. Please sign in again." });
    }

    const session = await client.session.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.revoked || session.userId !== userId) {
      return res
        .status(401)
        .json({
          message: "Your session is no longer active. Please sign in again.",
        });
    }

    const tokenMatches = await bcrypt.compare(
      refreshToken,
      session.refreshTokenHash,
    );
    if (!tokenMatches) {
      return res
        .status(401)
        .json({
          message: "Refresh token is no longer valid. Please sign in again.",
        });
    }

    const user = await client.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user)
      return res
        .status(401)
        .json({ message: "Account not found. Please sign in again." });

    const nextAccessToken = jwt.sign(
      { userid: user.id, sessionId, email: user.email },
      accessSecret,
      { expiresIn: ACCESS_TOKEN_TTL },
    );
    const nextRefreshToken = jwt.sign(
      { userid: user.id, sessionId },
      refreshSecret,
      { expiresIn: REFRESH_TOKEN_TTL },
    );
    const nextRefreshTokenHash = await bcrypt.hash(
      nextRefreshToken,
      BCRYPT_ROUNDS,
    );
    const rotated = await client.session.updateMany({
      where: {
        id: sessionId,
        refreshTokenHash: session.refreshTokenHash,
        revoked: false,
      },
      data: { refreshTokenHash: nextRefreshTokenHash },
    });
    if (rotated.count !== 1) {
      return res
        .status(401)
        .json({
          message: "Refresh token was already used. Please sign in again.",
        });
    }

    res.cookie("accessToken", nextAccessToken, {
      ...authCookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });
    res.cookie("refreshToken", nextRefreshToken, {
      ...authCookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("Session refresh failed:", err);
    return res.status(500).json({ message: "Could not refresh your session." });
  }
};

export const getCurrentUser = async (req: Request, res: Response) => {
  try {
    if (!req.userId) {
      return res.status(401).json({ message: "Unauthorized: No user found" });
    }

    const user = await client.user.findUnique({
      where: { id: req.userId },
      select: { id: true, name: true, email: true },
    });
    if (!user)
      return res.status(401).json({ message: "Unauthorized: User not found" });

    return res.status(200).json({ success: true, user });
  } catch (err) {
    console.error("Could not load authenticated user:", err);
    return res
      .status(500)
      .json({ message: "Could not verify sign-in status." });
  }
};
