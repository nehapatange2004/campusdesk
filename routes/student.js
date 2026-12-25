import express from "express"
import { protectedRoute } from "../middlewares/auth.js";
import { isAdmin } from "../middlewares/rbac.js";
import { getAllStudents, getStudentById, updateStudentProfile, updateStudentStatus } from "../controllers/student.js";

const router = express.Router();

// Admin student management routes
router.get("/", protectedRoute, isAdmin, getAllStudents);
router.get("/:studentId", protectedRoute, isAdmin, getStudentById);
router.put("/:studentId", protectedRoute, isAdmin, updateStudentProfile);
router.patch("/:studentId/status", protectedRoute, isAdmin, updateStudentStatus);


export default router
