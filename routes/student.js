// . Student Management APIs
// Base route: /api/students

// Student signup and Admin student management should remain separate.
// Method	Endpoint	Access	Purpose
// GET	/	Admin	List all students
// GET	/me	Student	Get own student profile
// GET	/:studentId	Admin	Get student details
// PUT	/:studentId	Admin	Update student profile
// PATCH	/:studentId/status	Admin	Activate/deactivate student
// Useful query parameters for GET /:
// ?page=1
// &limit=10
// &search=neha
// &departmentId=...
// &currentYear=4
// &isActive=true


// The Admin should be able to search by name, email, PRN, and department.
import express from "express"
import { protectedRoute } from "../middlewares/auth";



const router = express.Router();

// Admin student management routes
router.get("/", protectedRoute, isAdmin, getAllStudents);
router.get("/:studentId", protectedRoute, isAdmin, getStudentById);
router.put("/:studentId", protectedRoute, isAdmin, updateStudentProfile);
router.patch("/:studentId/status", protectedRoute, isAdmin, updateStudentStatus);


export default router
