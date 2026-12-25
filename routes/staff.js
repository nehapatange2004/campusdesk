import express from "express";
import { protectedRoute } from "../middlewares/auth.js";
import { isAdmin, isStaff } from "../middlewares/rbac.js";
import {
    getAllStaff,
    getMyStaffProfile,
    getStaffById,
    updateStaffProfile,
    updateStaffStatus
} from "../controllers/staff.js";

const router = express.Router();

// Staff self-access route (MUST come before /:staffId)
router.get("/me", protectedRoute, isStaff, getMyStaffProfile);

// Admin staff management routes
router.get("/", protectedRoute, isAdmin, getAllStaff);
router.get("/:staffId", protectedRoute, isAdmin, getStaffById);
router.put("/:staffId", protectedRoute, isAdmin, updateStaffProfile);
router.patch("/:staffId/status", protectedRoute, isAdmin, updateStaffStatus);

export default router;