import express from "express"
import { isAdmin } from "../middlewares/rbac.js";
import { protectedRoute } from "../middlewares/auth.js";
import { createNewDepartment, getAllDepartments, getDepartmentById, updateDepartmentDetails } from "../controllers/department.js";

const router = express.Router();

// GET all department and roles
router.get("/", getAllDepartments)

// GET department by its id
router.get("/:departmentId", getDepartmentById)

// Create a new department
router.post("/", protectedRoute, isAdmin, createNewDepartment);

// PUT - Edit department details
router.put("/:departmentId", protectedRoute, isAdmin, updateDepartmentDetails);

export default router;