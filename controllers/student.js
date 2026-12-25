import mongoose from "mongoose";
import User from "../models/User.js";
import StudentProfile from "../models/StudentProfile.js";
import Department from "../models/Department.js";
import { send_data, send_error } from "../utils/send_response.js";

// GET /api/students - List all students with pagination & filters (Admin)
export const getAllStudents = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const skip = (page - 1) * limit;

        const { search, departmentId, currentYear, isActive } = req.query;

        // Stage 1: Filter fields directly on StudentProfile
        const profileMatch = {};

        if (departmentId) {
            if (!mongoose.Types.ObjectId.isValid(departmentId)) {
                return send_error(res, 400, null, "Invalid departmentId format");
            }
            profileMatch.departmentId = new mongoose.Types.ObjectId(departmentId);
        }

        if (currentYear !== undefined && currentYear !== "") {
            const parsedYear = Number(currentYear);
            if (![1, 2, 3, 4, 5, 6].includes(parsedYear)) {
                return send_error(res, 400, null, "currentYear must be between 1 and 6");
            }
            profileMatch.currentYear = parsedYear;
        }

        // Stage 2: Filter fields across User (isActive, email) & StudentProfile (name, prn)
        const postLookupMatch = {};

        if (isActive === "true" || isActive === "false") {
            postLookupMatch["user.isActive"] = isActive === "true";
        }

        if (typeof search === "string" && search.trim()) {
            const escapedSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const searchRegex = new RegExp(escapedSearch, "i");
            postLookupMatch.$or = [
                { name: searchRegex },
                { prn: searchRegex },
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
                    prn: 1,
                    currentYear: 1,
                    admissionYear: 1,
                    passoutYear: 1,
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
                    students: [{ $skip: skip }, { $limit: limit }],
                    totalCount: [{ $count: "count" }]
                }
            }
        ];

        const [result] = await StudentProfile.aggregate(pipeline);
        const students = result?.students || [];
        const totalStudents = result?.totalCount[0]?.count || 0;
        const totalPages = Math.ceil(totalStudents / limit);

        return send_data(
            res,
            200,
            {
                students,
                pagination: {
                    totalStudents,
                    totalPages,
                    currentPage: page,
                    limit
                }
            },
            "Students fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// GET /api/students/:studentId - Get single student details by StudentProfile ID (Admin)
export const getStudentById = async (req, res) => {
    try {
        const { studentId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(studentId)) {
            return send_error(res, 400, null, "Invalid student ID format");
        }

        const student = await StudentProfile.findById(studentId)
            .populate("userId", "email role isActive createdAt")
            .populate("departmentId", "name code isActive");

        if (!student) {
            return send_error(res, 404, null, "Student not found");
        }

        return send_data(res, 200, { student }, "Student details fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// PUT /api/students/:studentId - Update student profile (Admin)
export const updateStudentProfile = async (req, res) => {
    try {
        const { studentId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(studentId)) {
            return send_error(res, 400, null, "Invalid student ID format");
        }

        const existingStudent = await StudentProfile.findById(studentId);
        if (!existingStudent) {
            return send_error(res, 404, null, "Student not found");
        }

        const {
            name,
            phone,
            prn,
            departmentId,
            currentYear,
            admissionYear,
            passoutYear,
            email
        } = req.body;

        const profileUpdates = {};

        if (typeof name === "string" && name.trim()) {
            profileUpdates.name = name.trim().replace(/\s+/g, " ");
        }

        if (typeof phone === "string") {
            profileUpdates.phone = phone.trim();
        }

        if (typeof prn === "string" && prn.trim()) {
            const cleanPrn = prn.trim().toUpperCase();
            const duplicatePrn = await StudentProfile.findOne({
                _id: { $ne: studentId },
                prn: cleanPrn
            });
            if (duplicatePrn) {
                return send_error(res, 409, null, "Another student already uses this PRN");
            }
            profileUpdates.prn = cleanPrn;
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

        if (currentYear !== undefined) {
            const parsedCurrentYear = Number(currentYear);
            if (![1, 2, 3, 4, 5, 6].includes(parsedCurrentYear)) {
                return send_error(res, 400, null, "currentYear must be between 1 and 6");
            }
            profileUpdates.currentYear = parsedCurrentYear;
        }

        if (admissionYear !== undefined) {
            const parsedAdmissionYear = Number(admissionYear);
            if (Number.isNaN(parsedAdmissionYear) || parsedAdmissionYear < 2000) {
                return send_error(res, 400, null, "Invalid admissionYear");
            }
            profileUpdates.admissionYear = parsedAdmissionYear;
        }

        if (passoutYear !== undefined) {
            const parsedPassoutYear = Number(passoutYear);
            const effectiveAdmission = profileUpdates.admissionYear ?? existingStudent.admissionYear;
            if (Number.isNaN(parsedPassoutYear) || parsedPassoutYear < effectiveAdmission) {
                return send_error(res, 400, null, "passoutYear cannot be earlier than admissionYear");
            }
            profileUpdates.passoutYear = parsedPassoutYear;
        }

        // Optional: Allow admin to update student's login email on the User document
        let emailUpdated = false;
        if (typeof email === "string" && email.trim()) {
            const cleanEmail = email.trim().toLowerCase();
            const duplicateUser = await User.findOne({
                _id: { $ne: existingStudent.userId },
                email: cleanEmail
            });
            if (duplicateUser) {
                return send_error(res, 409, null, "Email is already in use by another account");
            }
            await User.findByIdAndUpdate(
                existingStudent.userId,
                { email: cleanEmail },
                { runValidators: true }
            );
            emailUpdated = true;
        }
        if (Object.keys(profileUpdates).length === 0 && !emailUpdated) {
            return send_error(res, 400, null, "No valid fields provided for update");
        }
        const updatedStudent = await StudentProfile.findByIdAndUpdate(
            studentId,
            { $set: profileUpdates },
            { returnDocument: "after", runValidators: true }
        )
            .populate("userId", "email role isActive createdAt")
            .populate("departmentId", "name code isActive");
        return send_data(res, 200, { student: updatedStudent }, "Student profile updated successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// PATCH /api/students/:studentId/status - Activate/deactivate student (Admin)
export const updateStudentStatus = async (req, res) => {
    try {
        const { studentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(studentId)) {
            return send_error(res, 400, null, "Invalid student ID format");
        }
        const student = await StudentProfile.findById(studentId);
        if (!student) {
            return send_error(res, 404, null, "Student not found");
        }
        const user = await User.findById(student.userId);
        if (!user) {
            return send_error(res, 404, null, "Associated user account not found");
        }
        // Uses explicit boolean if provided in body; otherwise toggles current state
        user.isActive = typeof req.body.isActive === "boolean"
            ? req.body.isActive
            : !user.isActive;
        await user.save();
        return send_data(
            res,
            200,
            {
                studentId: student._id,
                userId: user._id,
                isActive: user.isActive
            },
            `Student account ${ user.isActive ? "activated" : "deactivated" } successfully`
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
}