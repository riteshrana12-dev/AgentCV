import { Router } from "express";
import {
  getCurrentUser,
  oauthSignin,
  refreshSession,
  signin,
  signout,
  signup,
} from "../controllers/auth.controller";
import {
  authMiddleware,
  trustedOriginMiddleware,
} from "../middleware/auth.middleware";
import { authRateLimit } from "../middleware/rateLimit.middleware";

const authRouter = Router();

authRouter.post("/signup", authRateLimit, trustedOriginMiddleware, signup);
authRouter.post("/signin", authRateLimit, trustedOriginMiddleware, signin);
authRouter.post("/oauth", authRateLimit, trustedOriginMiddleware, oauthSignin);
authRouter.post("/refresh", trustedOriginMiddleware, refreshSession);
authRouter.post("/signout", trustedOriginMiddleware, signout);
authRouter.get("/me", authMiddleware, getCurrentUser);

export default authRouter;
