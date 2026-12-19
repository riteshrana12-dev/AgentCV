import { Router } from "express";
import { authMiddleware } from "../middleware/auth.middleware";
import { bulkDeleteHistoryItems } from "../controllers/historyBulkDelete.controller";

const historyRouter = Router();
historyRouter.post("/bulk-delete", authMiddleware, bulkDeleteHistoryItems);

export default historyRouter;
