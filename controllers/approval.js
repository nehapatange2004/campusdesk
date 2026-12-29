// - getPendingVerification
// - verifyApplication
// - getMyApprovalTasks
// - getApprovalTask
// - approveApplication
// - rejectApplication


// approveApplication and rejectApplication process the configured approval stages.

// After each decision, the controller should:
// 1. Record the decision.
// 2. Update the corresponding task.
// 3. Update the application state.
// 4. Activate the next task if appropriate.
// 5. If all approval stages are complete, set the application to APPROVED.
import mongoose from "mongoose";
import ApprovalTask from "../models/ApprovalTask.js";
import ApprovalLog from "../models/ApprovalLog.js";
import Application from "../models/Application.js";
import StaffProfile from "../models/StaffProfile.js";
import { send_data, send_error } from "../utils/send_response.js";

// Helper: Build MongoDB filter matching tasks assigned to the logged-in Admin or Staff
const buildUserTaskScopeFilter = async (user) => {
    if (user.role === "admin") {
        return { approverRole: "admin" };
    }

    if (user.role === "staff") {
        const staffProfile = await StaffProfile.findOne({ userId: user._id }).select(
            "departmentId designation"
        );
        if (!staffProfile) {
            return null;
        }

        return {
            approverRole: "staff",
            designation: staffProfile.designation,
            $or: [
                { department: null },
                { department: staffProfile.departmentId }
            ]
        };
    }

    return null;
};

// Helper: Check if logged-in user is an eligible approver for a specific task
const isUserEligibleForTask = async (user, task) => {
    if (!user || !task) return false;

    if (task.approverRole === "admin") {
        return user.role === "admin";
    }

    if (task.approverRole === "staff") {
        if (user.role !== "staff") return false;

        const staffProfile = await StaffProfile.findOne({ userId: user._id }).select(
            "departmentId designation"
        );
        if (!staffProfile) return false;

        if (staffProfile.designation !== task.designation) {
            return false;
        }

        // College-wide scope (department === null) or matching department
        if (!task.department) return true;

        const taskDeptId = task.department._id
            ? task.department._id.toString()
            : task.department.toString();

        return taskDeptId === staffProfile.departmentId.toString();
    }

    return false;
};

// 1. GET /api/approval-tasks/my - Get pending & completed tasks assigned to logged-in user (Staff/Admin)
// Supports: ?status=PENDING (or COMPLETED / APPROVED / REJECTED)&page=1&limit=10
export const getMyApprovalTasks = async (req, res) => {
    try {
        const scopeFilter = await buildUserTaskScopeFilter(req.user);
        if (!scopeFilter) {
            return send_error(res, 403, null, "Forbidden: User is not eligible to view approval tasks");
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const skip = (page - 1) * limit;

        const queryFilter = { ...scopeFilter };
        const statusParam = typeof req.query.status === "string" ? req.query.status.trim().toUpperCase() : "";

        if (statusParam === "COMPLETED") {
            queryFilter.status = { $in: ["APPROVED", "REJECTED"] };
        } else if (["PENDING", "WAITING", "APPROVED", "REJECTED", "CANCELLED"].includes(statusParam)) {
            queryFilter.status = statusParam;
        } else {
            // Default: show actionable PENDING tasks + tasks already decided by this role/user
            queryFilter.status = { $in: ["PENDING", "APPROVED", "REJECTED"] };
        }

        const [tasks, totalTasks] = await Promise.all([
            ApprovalTask.find(queryFilter)
                .populate({
                    path: "application",
                    select: "student document deliveryMode currentStage status submittedAt",
                    populate: [
                        {
                            path: "student",
                            select: "name prn currentYear departmentId",
                            populate: { path: "departmentId", select: "name code" }
                        },
                        {
                            path: "document",
                            select: "name code deliveryMode"
                        }
                    ]
                })
                .populate("department", "name code")
                .populate({
                    path: "actedBy",
                    select: "email role staffProfile",
                    populate: { path: "staffProfile", select: "name designation" }
                })
                .sort({ status: 1, updatedAt: -1 })
                .skip(skip)
                .limit(limit),
            ApprovalTask.countDocuments(queryFilter)
        ]);

        return send_data(
            res,
            200,
            {
                tasks,
                pagination: {
                    totalTasks,
                    totalPages: Math.ceil(totalTasks / limit),
                    currentPage: page,
                    limit
                }
            },
            "Approval tasks fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 2. GET /api/approval-tasks/:taskId - Get approval task details (Eligible approver)
export const getApprovalTaskById = async (req, res) => {
    try {
        const { taskId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(taskId)) {
            return send_error(res, 400, null, "Invalid task ID format");
        }

        const task = await ApprovalTask.findById(taskId)
            .populate({
                path: "application",
                populate: [
                    {
                        path: "student",
                        select: "name prn phone currentYear admissionYear passoutYear departmentId userId",
                        populate: [
                            { path: "departmentId", select: "name code" },
                            { path: "userId", select: "email" }
                        ]
                    },
                    {
                        path: "document",
                        select: "name code description deliveryMode formFields"
                    }
                ]
            })
            .populate("department", "name code")
            .populate({
                path: "actedBy",
                select: "email role staffProfile",
                populate: { path: "staffProfile", select: "name designation" }
            });

        if (!task) {
            return send_error(res, 404, null, "Approval task not found");
        }

        const isEligible = await isUserEligibleForTask(req.user, task);
        if (!isEligible) {
            return send_error(res, 403, null, "Forbidden: You are not an eligible approver for this task");
        }

        return send_data(res, 200, { task }, "Approval task details fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 3. POST /api/approval-tasks/:taskId/approve - Approve current stage (Eligible approver)
export const approveTask = async (req, res) => {
    try {
        const { taskId } = req.params;
        const remarks = typeof req.body?.remarks === "string" ? req.body.remarks.trim() : "";

        if (!mongoose.Types.ObjectId.isValid(taskId)) {
            return send_error(res, 400, null, "Invalid task ID format");
        }

        const task = await ApprovalTask.findById(taskId);
        if (!task) {
            return send_error(res, 404, null, "Approval task not found");
        }

        const isEligible = await isUserEligibleForTask(req.user, task);
        if (!isEligible) {
            return send_error(res, 403, null, "Forbidden: You are not an eligible approver for this task");
        }

        if (task.status !== "PENDING") {
            return send_error(
                res,
                400,
                null,
                `Task cannot be approved because its current status is ${task.status}`
            );
        }

        const application = await Application.findById(task.application);
        if (!application) {
            return send_error(res, 404, null, "Associated application not found");
        }

        if (!["PENDING", "IN_REVIEW"].includes(application.status)) {
            return send_error(
                res,
                400,
                null,
                `Application cannot be approved in its current status (${application.status})`
            );
        }

        if (application.currentStage !== task.stageNumber) {
            return send_error(
                res,
                400,
                null,
                `Stage mismatch: application is currently at stage ${application.currentStage}`
            );
        }

        const now = new Date();

        // Atomically claim and approve the PENDING task to prevent duplicate approvals
        const approvedTask = await ApprovalTask.findOneAndUpdate(
            { _id: taskId, status: "PENDING" },
            {
                $set: {
                    status: "APPROVED",
                    actedBy: req.user._id,
                    actedAt: now,
                    ...(remarks && { remarks })
                }
            },
            { returnDocument: "after" }
        );

        if (!approvedTask) {
            return send_error(res, 409, null, "This task has already been processed by another approver");
        }

        // Create immutable audit log entry
        await ApprovalLog.create({
            application: application._id,
            approvalTask: approvedTask._id,
            performedBy: req.user._id,
            stageNumber: approvedTask.stageNumber,
            action: "APPROVED",
            ...(remarks && { remarks }),
            actionAt: now
        });

        // Activate the next WAITING stage if one exists
        const nextTask = await ApprovalTask.findOneAndUpdate(
            {
                application: application._id,
                stageNumber: approvedTask.stageNumber + 1,
                status: "WAITING"
            },
            { $set: { status: "PENDING" } },
            { returnDocument: "after" }
        );
        if (nextTask) {
            application.currentStage = nextTask.stageNumber;
            application.status = "IN_REVIEW";
        } else {
            // Final stage approved
            application.status = "APPROVED";
        }
        await application.save();
        return send_data(
            res,
            200,
            {
                task: approvedTask,
                nextTask: nextTask || null,
                application
            },
            nextTask
                ? `Stage ${approvedTask.stageNumber} approved. Moved to stage ${nextTask.stageNumber} (${nextTask.stageName}).`
                : "Final stage approved. Application is now APPROVED."
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 4. POST /api/approval-tasks/:taskId/reject - Reject current stage (Eligible approver)
export const rejectTask = async (req, res) => {
    try {
        const { taskId } = req.params;
        const remarks = typeof req.body?.remarks === "string" ? req.body.remarks.trim() : "";
        if (!mongoose.Types.ObjectId.isValid(taskId)) {
            return send_error(res, 400, null, "Invalid task ID format");
        }
        if (!remarks) {
            return send_error(res, 400, null, "Rejection remarks are required");
        }
        const task = await ApprovalTask.findById(taskId);
        if (!task) {
            return send_error(res, 404, null, "Approval task not found");
        }
        const isEligible = await isUserEligibleForTask(req.user, task);
        if (!isEligible) {
            return send_error(res, 403, null, "Forbidden: You are not an eligible approver for this task");
        }
        if (task.status !== "PENDING") {
            return send_error(
                res,
                400,
                null,
                `Task cannot be rejected because its current status is ${task.status}`
            );
        }
        const application = await Application.findById(task.application);
        if (!application) {
            return send_error(res, 404, null, "Associated application not found");
        }
        if (!["PENDING", "IN_REVIEW"].includes(application.status)) {
            return send_error(
                res,
                400,
                null,
                `Application cannot be rejected in its current status (${application.status})`
            );
        }
        const now = new Date();
        // Atomically claim and reject the PENDING task
        const rejectedTask = await ApprovalTask.findOneAndUpdate(
            { _id: taskId, status: "PENDING" },
            {
                $set: {
                    status: "REJECTED",
                    actedBy: req.user._id,
                    actedAt: now,
                    remarks
                }
            },
            { returnDocument: "after" }
        );
        if (!rejectedTask) {
            return send_error(res, 409, null, "This task has already been processed by another approver");
        }
        // Create immutable audit log entry
        await ApprovalLog.create({
            application: application._id,
            approvalTask: rejectedTask._id,
            performedBy: req.user._id,
            stageNumber: rejectedTask.stageNumber,
            action: "REJECTED",
            remarks,
            actionAt: now
        });
        // Cancel all subsequent WAITING tasks
        await ApprovalTask.updateMany(
            {
                application: application._id,
                stageNumber: { $gt: rejectedTask.stageNumber },
                status: "WAITING"
            },
            { $set: { status: "CANCELLED" } }
        );
        // Mark application as REJECTED
        application.status = "REJECTED";
        application.rejectionReason = remarks;
        application.completedAt = now;
        await application.save();
        return send_data(
            res,
            200,
            {
                task: rejectedTask,
                application
            },
            `Application rejected at stage ${rejectedTask.stageNumber} (${rejectedTask.stageName})`
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};