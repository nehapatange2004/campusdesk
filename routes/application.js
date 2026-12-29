import express from "express";
import { protectedRoute } from "../middlewares/auth.js";
import { isStudent } from "../middlewares/rbac.js";
import { send_error } from "../utils/send_response.js";
import {
    submitApplication,
    getMyApplications,
    getAccessibleApplications,
    getApplicationById,
    getApplicationHistory,
    getApplicationTasks,
    cancelApplication
} from "../controllers/application.js";
import { handleApplicationUploads } from "../middlewares/upload.js";

const router = express.Router();

const isAdminOrStaff = (req, res, next) => {
    if (!req.user || !["admin", "staff"].includes(req.user.role)) {
        return send_error(res, 403, null, "Forbidden: Only admin or staff can access");
    }
    next();
};

// Student routes (keep /my before /:applicationId)
router.post("/", protectedRoute, isStudent, handleApplicationUploads, submitApplication);
router.get("/my", protectedRoute, isStudent, getMyApplications);
router.post("/:applicationId/cancel", protectedRoute, isStudent, cancelApplication);

// Admin / Staff list route
router.get("/", protectedRoute, isAdminOrStaff, getAccessibleApplications);

// Authorized user routes (Admin, owner Student, or eligible Staff checked in controller)
router.get("/:applicationId", protectedRoute, getApplicationById);
router.get("/:applicationId/history", protectedRoute, getApplicationHistory);
router.get("/:applicationId/tasks", protectedRoute, getApplicationTasks);

export default router;