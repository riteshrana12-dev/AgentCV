import { Router } from "express";
import { getCurrentUser, oauthSignin, refreshSession, signin, signout, signup } from "../controllers/auth.controller";
import { authMiddleware, trustedOriginMiddleware } from "../middleware/auth.middleware";

const authRouter = Router();

authRouter.post("/signup", trustedOriginMiddleware, signup);
authRouter.post("/signin", trustedOriginMiddleware, signin);
authRouter.post("/oauth", trustedOriginMiddleware, oauthSignin);
authRouter.post("/refresh", trustedOriginMiddleware, refreshSession);
authRouter.post("/signout", trustedOriginMiddleware, signout);
authRouter.get("/me", authMiddleware, getCurrentUser);

export default authRouter;
