import { Router } from "express";
import { oauthSignin, signin, signout, signup } from "../controllers/auth.controller";

const authRouter = Router();

authRouter.post("/signup", signup);
authRouter.post("/signin", signin);
authRouter.post("/oauth", oauthSignin);
authRouter.post("/signout", signout);

export default authRouter;
