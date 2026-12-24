import express from "express"
import Department from "../models/Department.js";
import { send_data, send_error } from "../utils/send_response.js";
import constants from "../config/constants.json" with { type: 'json' };
import mongoose from "mongoose";
import { isAdmin } from "../middlewares/rbac.js";
import { protectedRoute } from "../middlewares/auth.js";
const router = express.Router();

const designations = constants["designations"]
// Method	Endpoint	Access	Purpose
// GET	/	Authenticated	Get all departments
// GET	/:departmentId	Admin	Get department details
// POST	/	Admin	Create department
// PUT	/:departmentId	Admin	Update department
// PATCH	/:departmentId/status	Admin	Activate/deactivate department

// GET all department and roles
router.get("/", async (req, res) => {
    try {
        const departments = await Department.find();
        // console.log(departments)
        return send_data(res, 200, { departments, designations }, "Sucess");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server error");
    }

})

// GET department by its id
router.get("/:departmentId", async (req, res) => {
    try {
        const { departmentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(departmentId)) {
            return send_error(res, 400, null, "Invalid department ID format");
        }

        const department = await Department.findById(departmentId);

        if (!department) {
            return send_error(res, 404, null, "Department not found");
        }

        return send_data(res, 200, { department }, "Department fetched successfully")

    } catch (err) {
        return send_error(res, 500, err, "Internal Server error");
    }
})

// Create a new department
router.post("/", protectedRoute, isAdmin, async (req, res) => {
    try {
        const { name, code } = req.body
        const cleanName = name?.trim()
        const cleanCode = code?.trim()?.toUpperCase()

        if (!cleanName || !cleanCode) {
            return send_error(res, 400, null, "Department name and code are required");
        }

        // Case-insensitive check for name, exact check for already-uppercased code
        const existingDept = await Department.findOne({
            $or: [
                { name: { $regex: new RegExp(`^${cleanName}$`, "i") } },
                { code: cleanCode }
            ]
        });

        if (existingDept) {
            return send_error(res, 409, null, "Department with this name or code already exists");
        }

        const newDepartment = await Department.create({
            name: cleanName,
            code: cleanCode
        });

        return send_data(res, 201, { department: newDepartment }, "Department created successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server error");
    }
});

// PUT - Edit department details
router.put("/:departmentId", protectedRoute, isAdmin, async (req, res) => {
    try {
        const { departmentId } = req.params
        const { name, code, activityStatus } = req.body
        const cleanName = name?.trim()
        const cleanCode = code?.trim()?.toUpperCase()
        

        if (!cleanName || !cleanCode) {
            return send_error(res, 400, null, "Department name and code are required");
        }

        if (!mongoose.Types.ObjectId.isValid(departmentId)) {
            return send_error(res, 400, null, "Invalid department ID format");
        }

        if (!cleanName || !cleanCode) {
            return send_error(res, 400, null, "Department name and code are required");
        }

        const duplicateDept = await Department.findOne({
            _id: { $ne: departmentId },
            $or: [
                { name: { $regex: new RegExp(`^${cleanName}$`, "i") } },
                { code: cleanCode }
            ]
        });

        if (duplicateDept) {
            return send_error(res, 409, null, "Another department already uses this name or code");
        }

        const updatedDepartment = await Department.findByIdAndUpdate(
            departmentId,
            { name: cleanName, code: cleanCode, isActive: activityStatus },
            { new: true, runValidators: true }
        );

        if (!updatedDepartment) {
            return send_error(res, 404, null, "Department not found");
        }

        return send_data(res, 200, { department: updatedDepartment }, "Department updated successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server error");
    }
});

export default router;