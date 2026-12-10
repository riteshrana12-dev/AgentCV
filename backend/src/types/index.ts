import { JwtPayload } from "jsonwebtoken";

export interface DecodedToken extends JwtPayload {
  userid?: string;
  userId?: string;
  sessionId?: string;
  email?: string;
}
