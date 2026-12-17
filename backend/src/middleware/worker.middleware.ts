import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "node:crypto";

export const wokerMiddlewareSecret = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const supplied = req.headers["x-worker-secret"];
    const expected = process.env.WORKER_SECRET;
    const matches =
      typeof supplied === "string" &&
      typeof expected === "string" &&
      expected.length > 0 &&
      Buffer.byteLength(supplied) === Buffer.byteLength(expected) &&
      timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));

    if (!matches) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }
    return next();
  } catch (error: any) {
    return res.status(500).json({
      message: error.message,
    });
  }
};
