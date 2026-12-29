import express from "express";
import { protectedRoute } from "../middlewares/auth.js";
import { send_error } from "../utils/send_response.js";
import {
    getMyApprovalTasks,
    getApprovalTaskById,
    approveTask,
    rejectTask
} from "../controllers/approval.js";

const router = express.Router();

const isAdminOrStaff = (req, res, next) => {
    if (!req.user || !["admin", "staff"].includes(req.user.role)) {
        return send_error(res, 403, null, "Forbidden: Only admin or staff can access");
    }
    next();
};

// Keep /my before /:taskId
router.get("/my", protectedRoute, isAdminOrStaff, getMyApprovalTasks);

router.get("/:taskId", protectedRoute, isAdminOrStaff, getApprovalTaskById);
router.post("/:taskId/approve", protectedRoute, isAdminOrStaff, approveTask);
router.post("/:taskId/reject", protectedRoute, isAdminOrStaff, rejectTask);

export default router;