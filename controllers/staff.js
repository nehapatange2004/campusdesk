import mongoose from "mongoose";
import User from "../models/User.js";
import StaffProfile from "../models/StaffProfile.js";
import Department from "../models/Department.js";
import constants from "../config/constants.json" with { type: "json" };
import { send_data, send_error } from "../utils/send_response.js";

// 1. GET /api/staff - List all staff with pagination & filters (Admin)
// Supports: ?page=1&limit=10&search=sharma&departmentId=...&designation=...&isActive=true
export const getAllStaff = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const skip = (page - 1) * limit;

        const { search, departmentId, designation, isActive } = req.query;

        // Stage 1: Filter fields directly on StaffProfile
        const profileMatch = {};

        if (departmentId) {
            if (!mongoose.Types.ObjectId.isValid(departmentId)) {
                return send_error(res, 400, null, "Invalid departmentId format");
            }
            profileMatch.departmentId = new mongoose.Types.ObjectId(departmentId);
        }

        if (typeof designation === "string" && designation.trim()) {
            const cleanDesignation = designation.trim();
            if (!constants["designations"].includes(cleanDesignation)) {
                return send_error(res, 400, null, "Invalid designation filter");
            }
            profileMatch.designation = cleanDesignation;
        }

        // Stage 2: Filter across User (isActive, email) & StaffProfile (name, phone)
        const postLookupMatch = {};

        if (isActive === "true" || isActive === "false") {
            postLookupMatch["user.isActive"] = isActive === "true";
        }

        if (typeof search === "string" && search.trim()) {
            const escapedSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const searchRegex = new RegExp(escapedSearch, "i");
            postLookupMatch.$or = [
                { name: searchRegex },
                { phone: searchRegex },
                { "user.email": searchRegex }
            ];
        }

        const pipeline = [
            { $match: profileMatch },
            {
                $lookup: {
                    from: "users",
                    localField: "userId",
                    foreignField: "_id",
                    as: "user"
                }
            },
            { $unwind: "$user" },
            ...(Object.keys(postLookupMatch).length > 0 ? [{ $match: postLookupMatch }] : []),
            {
                $lookup: {
                    from: "departments",
                    localField: "departmentId",
                    foreignField: "_id",
                    as: "department"
                }
            },
            {
                $unwind: {
                    path: "$department",
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $project: {
                    name: 1,
                    phone: 1,
                    designation: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    user: {
                        _id: "$user._id",
                        email: "$user.email",
                        role: "$user.role",
                        isActive: "$user.isActive"
                    },
                    department: {
                        _id: "$department._id",
                        name: "$department.name",
                        code: "$department.code"
                    }
                }
            },
            { $sort: { createdAt: -1 } },
            {
                $facet: {
                    staff: [{ $skip: skip }, { $limit: limit }],
                    totalCount: [{ $count: "count" }]
                }
            }
        ];

        const [result] = await StaffProfile.aggregate(pipeline);
        const staff = result?.staff || [];
        const totalStaff = result?.totalCount[0]?.count || 0;
        const totalPages = Math.ceil(totalStaff / limit);

        return send_data(
            res,
            200,
            {
                staff,
                pagination: {
                    totalStaff,
                    totalPages,
                    currentPage: page,
                    limit
                }
            },
            "Staff list fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 2. GET /api/staff/me - Get logged-in staff's own profile (Staff)
export const getMyStaffProfile = async (req, res) => {
    try {
        const staff = await StaffProfile.findOne({ userId: req.user._id })
            .populate("userId", "email role isActive createdAt")
            .populate("departmentId", "name code isActive");

        if (!staff) {
            return send_error(res, 404, null, "Staff profile not found");
        }

        return send_data(res, 200, { staff }, "Staff profile fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 3. GET /api/staff/:staffId - Get single staff details by StaffProfile ID (Admin)
export const getStaffById = async (req, res) => {
    try {
        const { staffId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(staffId)) {
            return send_error(res, 400, null, "Invalid staff ID format");
        }

        const staff = await StaffProfile.findById(staffId)
            .populate("userId", "email role isActive createdAt")
            .populate("departmentId", "name code isActive");

        if (!staff) {
            return send_error(res, 404, null, "Staff member not found");
        }

        return send_data(res, 200, { staff }, "Staff details fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 4. PUT /api/staff/:staffId - Update staff profile (Admin)
export const updateStaffProfile = async (req, res) => {
    try {
        const { staffId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(staffId)) {
            return send_error(res, 400, null, "Invalid staff ID format");
        }

        const existingStaff = await StaffProfile.findById(staffId);
        if (!existingStaff) {
            return send_error(res, 404, null, "Staff member not found");
        }

        const { name, phone, departmentId, designation, email } = req.body;
        const profileUpdates = {};

        if (typeof name === "string" && name.trim()) {
            profileUpdates.name = name.trim().replace(/\s+/g, " ");
        }

        if (typeof phone === "string") {
            const cleanPhone = phone.trim();
            if (!cleanPhone) {
                return send_error(res, 400, null, "Phone number cannot be empty");
            }
            profileUpdates.phone = cleanPhone;
        }

        if (departmentId !== undefined) {
            if (!mongoose.Types.ObjectId.isValid(departmentId)) {
                return send_error(res, 400, null, "Invalid departmentId format");
            }
            const deptExists = await Department.findById(departmentId);
            if (!deptExists) {
                return send_error(res, 404, null, "Department not found");
            }
            profileUpdates.departmentId = departmentId;
        }

        if (designation !== undefined) {
            if (typeof designation !== "string" || !constants["designations"].includes(designation.trim())) {
                return send_error(
                    res,
                    400,
                    null,
                    `Invalid designation. Allowed values: ${constants["designations"].join(", ")}`
                );
            }
            profileUpdates.designation = designation.trim();
        }

        // Optional: Allow admin to update staff login email on the User document
        let emailUpdated = false;
        if (typeof email === "string" && email.trim()) {
            const cleanEmail = email.trim().toLowerCase();
            const duplicateUser = await User.findOne({
                _id: { $ne: existingStaff.userId },
                email: cleanEmail
            });
            if (duplicateUser) {
                return send_error(res, 409, null, "Email is already in use by another account");
            }
            await User.findByIdAndUpdate(
                existingStaff.userId,
                { email: cleanEmail },
                { runValidators: true }
            );
            emailUpdated = true;
        }

        if (Object.keys(profileUpdates).length === 0 && !emailUpdated) {
            return send_error(res, 400, null, "No valid fields provided for update");
        }

        const updatedStaff = await StaffProfile.findByIdAndUpdate(
            staffId,
            { $set: profileUpdates },
            { returnDocument: "after", runValidators: true }
        )
            .populate("userId", "email role isActive createdAt")
            .populate("departmentId", "name code isActive");

        return send_data(res, 200, { staff: updatedStaff }, "Staff profile updated successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 5. PATCH /api/staff/:staffId/status - Activate/deactivate staff (Admin)
export const updateStaffStatus = async (req, res) => {
    try {
        const { staffId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(staffId)) {
            return send_error(res, 400, null, "Invalid staff ID format");
        }

        const staff = await StaffProfile.findById(staffId);
        if (!staff) {
            return send_error(res, 404, null, "Staff member not found");
        }

        const user = await User.findById(staff.userId);
        if (!user) {
            return send_error(res, 404, null, "Associated user account not found");
        }
        user.isActive = typeof req.body.isActive === "boolean"
            ? req.body.isActive
            : !user.isActive;
        await user.save();
        return send_data(
            res,
            200,
            {
                staffId: staff._id,
                userId: user._id,
                isActive: user.isActive
            },
            `Staff account ${user.isActive ? "activated" : "deactivated"} successfully`
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};