import mongoose from "mongoose";
import Application from "../models/Application.js";
import Document from "../models/Document.js";
import StudentProfile from "../models/StudentProfile.js";
import StaffProfile from "../models/StaffProfile.js";
import ApprovalTask from "../models/ApprovalTask.js";
import ApprovalLog from "../models/ApprovalLog.js";
import { send_data, send_error } from "../utils/send_response.js";
import { uploadBufferToCloudinary } from "../config/cloudinary.js";
import crypto from "crypto";
import IssuedDocument from "../models/IssuedDocument.js";
// Helper: Resolve studentProfile field value securely on the server
const resolveStudentProfileValue = (sourceKey, studentProfile, user) => {
    if (sourceKey === "email") {
        return user?.email ?? "";
    }
    if (sourceKey === "departmentId") {
        return studentProfile.departmentId?._id
            ? studentProfile.departmentId._id.toString()
            : studentProfile.departmentId?.toString() ?? "";
    }
    return studentProfile[sourceKey] ?? "";
};

// Helper: Validate manual form inputs against FieldType rules
const validateManualFieldValue = (field, rawValue) => {
    const { label, required, options, fieldType } = field;
    const isEmpty =
        rawValue === undefined ||
        rawValue === null ||
        (typeof rawValue === "string" && rawValue.trim() === "") ||
        (Array.isArray(rawValue) && rawValue.length === 0);

    if (required && isEmpty) {
        return `${label} is required`;
    }

    if (isEmpty) {
        return null;
    }

    const inputType = fieldType?.inputType;
    const validation = fieldType?.validation || {};

    if (inputType === "number") {
        const numVal = Number(rawValue);
        if (Number.isNaN(numVal)) {
            return `${label} must be a valid number`;
        }
        if (validation.min !== undefined && numVal < validation.min) {
            return `${label} must be at least ${validation.min}`;
        }
        if (validation.max !== undefined && numVal > validation.max) {
            return `${label} must be at most ${validation.max}`;
        }
    }

    if (["text", "textarea", "email"].includes(inputType)) {
        const strVal = String(rawValue).trim();
        if (validation.minLength !== undefined && strVal.length < validation.minLength) {
            return `${label} must be at least ${validation.minLength} characters`;
        }
        if (validation.maxLength !== undefined && strVal.length > validation.maxLength) {
            return `${label} must be at most ${validation.maxLength} characters`;
        }
        if (validation.pattern) {
            const regex = new RegExp(validation.pattern);
            if (!regex.test(strVal)) {
                return `${label} format is invalid`;
            }
        }
        if (inputType === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(strVal)) {
            return `${label} must be a valid email address`;
        }
    }

    if (inputType === "date") {
        const parsedDate = new Date(rawValue);
        if (Number.isNaN(parsedDate.getTime())) {
            return `${label} must be a valid date`;
        }
    }

    if (inputType === "checkbox" && typeof rawValue !== "boolean") {
        return `${label} must be a boolean value`;
    }

    if (inputType === "select" && Array.isArray(options) && options.length > 0) {
        if (!options.includes(String(rawValue))) {
            return `${label} must be one of: ${options.join(", ")}`;
        }
    }

    return null;
};

// Helper: Check if logged-in user (admin, owner student, or eligible staff) can access an application
const checkApplicationAccess = async (user, application) => {
    if (!user || !application) return false;

    if (user.role === "admin") {
        return true;
    }

    if (user.role === "student") {
        const studentProfile = await StudentProfile.findOne({ userId: user._id }).select("_id");
        if (!studentProfile) return false;
        const appStudentId = application.student?._id
            ? application.student._id.toString()
            : application.student.toString();
        return appStudentId === studentProfile._id.toString();
    }

    if (user.role === "staff") {
        const staffProfile = await StaffProfile.findOne({ userId: user._id }).select(
            "departmentId designation"
        );
        if (!staffProfile) return false;

        const matchingTask = await ApprovalTask.exists({
            application: application._id,
            approverRole: "staff",
            designation: staffProfile.designation,
            $or: [
                { department: null },
                { department: staffProfile.departmentId }
            ]
        });

        return Boolean(matchingTask);
    }

    return false;
};

// 1. POST /api/applications - Submit a new certificate application (Student)
export const submitApplication = async (req, res) => {
    try {
        const { documentId, deliveryMode } = req.body;

        // Parse formData if sent as a JSON string inside multipart/form-data
        let rawFormData = req.body.formData ?? {};
        if (typeof rawFormData === "string") {
            try {
                rawFormData = JSON.parse(rawFormData);
            } catch {
                return send_error(res, 400, null, "formData must be valid JSON");
            }
        }

        if (!documentId || !mongoose.Types.ObjectId.isValid(documentId)) {
            return send_error(res, 400, null, "Valid documentId is required");
        }

        if (!["SOFT_COPY", "HARD_COPY"].includes(deliveryMode)) {
            return send_error(res, 400, null, "deliveryMode must be either SOFT_COPY or HARD_COPY");
        }

        if (typeof rawFormData !== "object" || rawFormData === null || Array.isArray(rawFormData)) {
            return send_error(res, 400, null, "formData must be a valid key-value object");
        }

        // Map uploaded files by their form fieldname (which matches field.fieldKey)
        const uploadedFilesMap = new Map();
        if (Array.isArray(req.files)) {
            for (const file of req.files) {
                uploadedFilesMap.set(file.fieldname, file);
            }
        }

        // Fetch logged-in student's profile
        const studentProfile = await StudentProfile.findOne({ userId: req.user._id });
        if (!studentProfile) {
            return send_error(res, 404, null, "Student profile not found");
        }

        // 1. Validate selected document
        const document = await Document.findOne({
            _id: documentId,
            isActive: true
        }).populate("formFields.fieldType", "name inputType validation isActive");

        if (!document) {
            return send_error(res, 404, null, "Document type not found or currently inactive");
        }

        if (document.deliveryMode && document.deliveryMode !== deliveryMode) {
            return send_error(
                res,
                400,
                null,
                `This document only supports ${document.deliveryMode} delivery`
            );
        }

        // 2 & 3. Validate all fields FIRST before uploading files to Cloudinary
        const finalFormData = new Map();
        const filesToUpload = [];

        for (const field of document.formFields) {
            const inputType = field.fieldType?.inputType;

            // Case A: Auto-populated from StudentProfile
            if (field.source === "studentProfile") {
                const profileVal = resolveStudentProfileValue(
                    field.sourceKey,
                    studentProfile,
                    req.user
                );
                if (field.required && (profileVal === "" || profileVal === null || profileVal === undefined)) {
                    return send_error(
                        res,
                        400,
                        null,
                        `Missing required profile information (${field.sourceKey}) in your student profile`
                    );
                }
                finalFormData.set(field.fieldKey, profileVal);
                continue;
            }

            // Case B: File upload field
            if (inputType === "file") {
                const fileObj = uploadedFilesMap.get(field.fieldKey);
                if (field.required && !fileObj) {
                    return send_error(res, 400, null, `${field.label} file is required`);
                }
                if (fileObj) {
                    filesToUpload.push({ fieldKey: field.fieldKey, file: fileObj });
                }
                continue;
            }

            // Case C: Standard manual input field
            const submittedValue = rawFormData[field.fieldKey];
            const validationError = validateManualFieldValue(field, submittedValue);
            if (validationError) {
                return send_error(res, 400, null, validationError);
            }
            if (submittedValue !== undefined) {
                finalFormData.set(
                    field.fieldKey,
                    typeof submittedValue === "string" ? submittedValue.trim() : submittedValue
                );
            }
        }

        // Upload validated files to Cloudinary
        for (const { fieldKey, file } of filesToUpload) {
            const cloudResult = await uploadBufferToCloudinary(file.buffer, {
                folder: `certflow/applications/${studentProfile.prn}`,
                public_id: `${document.code}_${fieldKey}_${Date.now()}`
            });

            finalFormData.set(fieldKey, {
                url: cloudResult.secure_url,
                publicId: cloudResult.public_id,
                originalName: file.originalname,
                mimeType: file.mimetype,
                size: file.size
            });
        }

        // 4. Snapshot configured workflow sorted by stageNumber
        const workflowSnapshot = [...(document.approvalWorkflow || [])]
            .sort((a, b) => a.stageNumber - b.stageNumber)
            .map((stage) => ({
                stageNumber: stage.stageNumber,
                stageName: stage.stageName,
                approverRole: stage.approverRole,
                ...(stage.designation && { designation: stage.designation }),
                departmentScope: stage.departmentScope,
                ...(stage.department && { department: stage.department }),
                approvalRule: stage.approvalRule || "ANY"
            }));

        const hasWorkflow = workflowSnapshot.length > 0;
        const isDirectHardCopy = !hasWorkflow && deliveryMode === "HARD_COPY";

        // 5. Create application
        const application = await Application.create({
            student: studentProfile._id,
            document: document._id,
            deliveryMode,
            formData: finalFormData,
            workflowSnapshot,
            currentStage: hasWorkflow ? 1 : 0,
            status: hasWorkflow
                ? "PENDING"
                : isDirectHardCopy
                    ? "AWAITING_COLLECTION"
                    : "APPROVED",
            submittedAt: new Date()
        });

        // 6. Generate ApprovalTask documents if workflow exists, OR direct IssuedDocument for 0-stage HARD_COPY
        let tasks = [];
        let issuedDocument = null;

        if (hasWorkflow) {
            const taskDocs = workflowSnapshot.map((stage, index) => {
                let resolvedDepartment = null;
                if (stage.departmentScope === "studentDepartment") {
                    resolvedDepartment = studentProfile.departmentId;
                } else if (stage.departmentScope === "specificDepartment") {
                    resolvedDepartment = stage.department || null;
                }

                return {
                    application: application._id,
                    stageNumber: stage.stageNumber,
                    stageName: stage.stageName,
                    approverRole: stage.approverRole,
                    ...(stage.designation && { designation: stage.designation }),
                    department: resolvedDepartment,
                    approvalRule: stage.approvalRule || "ANY",
                    status: index === 0 ? "PENDING" : "WAITING"
                };
            });

            tasks = await ApprovalTask.insertMany(taskDocs);
        } else if (isDirectHardCopy) {
            const year = new Date().getFullYear();
            const randomHex = crypto.randomBytes(3).toString("hex").toUpperCase();

            issuedDocument = await IssuedDocument.create({
                application: application._id,
                documentNumber: `${document.code}-${year}-${randomHex}`,
                verificationId: crypto.randomUUID(),
                issuedAt: new Date(),
                status: "VALID",
                collectionOTP: null
            });

            application.issuedDocument = issuedDocument._id;
            await application.save();
        }

        if (!document.isLocked) {
            document.isLocked = true;
            await document.save();
        }

        return send_data(
            res,
            201,
            {
                application,
                tasks,
                ...(issuedDocument && { issuedDocument })
            },
            isDirectHardCopy
                ? "Application submitted. Ready for physical collection via OTP verification."
                : "Application submitted successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 2. GET /api/applications/my - Get own applications (Student)
export const getMyApplications = async (req, res) => {
    try {
        const studentProfile = await StudentProfile.findOne({ userId: req.user._id }).select("_id");
        if (!studentProfile) {
            return send_error(res, 404, null, "Student profile not found");
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const skip = (page - 1) * limit;

        const filter = { student: studentProfile._id };
        if (typeof req.query.status === "string" && req.query.status.trim()) {
            filter.status = req.query.status.trim().toUpperCase();
        }

        const [applications, totalApplications] = await Promise.all([
            Application.find(filter)
                .populate("document", "name code description deliveryMode")
                .populate({
                    path: "tasks",
                    select: "stageNumber stageName approverRole designation status actedBy actedAt remarks",
                    populate: {
                        path: "actedBy",
                        select: "email role staffProfile",
                        populate: { path: "staffProfile", select: "name designation" }
                    }
                })
                .sort({ submittedAt: -1 })
                .skip(skip)
                .limit(limit),
            Application.countDocuments(filter)
        ]);

        return send_data(
            res,
            200,
            {
                applications,
                pagination: {
                    totalApplications,
                    totalPages: Math.ceil(totalApplications / limit),
                    currentPage: page,
                    limit
                }
            },
            "Applications fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 3. GET /api/applications - List applications accessible to Admin or Staff
/**
 * Controller: GET /api/applications
 * Access: Admin / Staff
 * Purpose: Lists applications accessible to the logged-in Admin or Staff member
 *          with pagination, optional filters, and populated workflow `tasks`.
 */
export const getAccessibleApplications = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const skip = (page - 1) * limit;

        const { status, documentId, taskStatus } = req.query;
        const appFilter = {};

        // Optional filter by overall application status
        if (typeof status === "string" && status.trim()) {
            appFilter.status = status.trim().toUpperCase();
        }

        // Optional filter by document type
        if (documentId) {
            if (!mongoose.Types.ObjectId.isValid(documentId)) {
                return send_error(res, 400, null, "Invalid documentId format");
            }
            appFilter.document = documentId;
        }

        // Staff users only see applications where an ApprovalTask matches their role & department
        if (req.user.role === "staff") {
            const staffProfile = await StaffProfile.findOne({ userId: req.user._id }).select(
                "departmentId designation"
            );
            if (!staffProfile) {
                return send_error(res, 404, null, "Staff profile not found");
            }

            const taskQuery = {
                approverRole: "staff",
                designation: staffProfile.designation,
                $or: [
                    { department: null },
                    { department: staffProfile.departmentId }
                ]
            };

            if (typeof taskStatus === "string" && taskStatus.trim()) {
                taskQuery.status = taskStatus.trim().toUpperCase();
            }

            const accessibleAppIds = await ApprovalTask.distinct("application", taskQuery);
            appFilter._id = { $in: accessibleAppIds };
        }

        // Fetch applications with student, document, and workflow tasks populated
        const [applications, totalApplications] = await Promise.all([
            Application.find(appFilter)
                .populate({
                    path: "student",
                    select: "name prn phone currentYear departmentId",
                    populate: { path: "departmentId", select: "name code" }
                })
                .populate("document", "name code deliveryMode")
                .populate({
                    path: "tasks",
                    select: "stageNumber stageName approverRole designation status actedBy actedAt remarks",
                    populate: {
                        path: "actedBy",
                        select: "email role staffProfile",
                        populate: { path: "staffProfile", select: "name designation" }
                    }
                })
                .sort({ submittedAt: -1 })
                .skip(skip)
                .limit(limit),
            Application.countDocuments(appFilter)
        ]);

        return send_data(
            res,
            200,
            {
                applications,
                pagination: {
                    totalApplications,
                    totalPages: Math.ceil(totalApplications / limit),
                    currentPage: page,
                    limit
                }
            },
            "Applications fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 4. GET /api/applications/:applicationId - Get single application details (Authorized user)
export const getApplicationById = async (req, res) => {
    try {
        const { applicationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(applicationId)) {
            return send_error(res, 400, null, "Invalid application ID format");
        }
        const application = await Application.findById(applicationId)
            .populate({
                path: "student",
                select: "name prn phone currentYear admissionYear passoutYear departmentId userId",
                populate: [
                    { path: "departmentId", select: "name code" },
                    { path: "userId", select: "email" }
                ]
            })
            .populate("document", "name code description deliveryMode formFields")
            .populate("workflowSnapshot.department", "name code");
        if (!application) {
            return send_error(res, 404, null, "Application not found");
        }
        const hasAccess = await checkApplicationAccess(req.user, application);
        if (!hasAccess) {
            return send_error(res, 403, null, "Forbidden: You do not have access to this application");
        }
        return send_data(res, 200, { application }, "Application details fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 5. GET /api/applications/:applicationId/history - Get chronological approval history (Authorized user)
export const getApplicationHistory = async (req, res) => {
    try {
        const { applicationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(applicationId)) {
            return send_error(res, 400, null, "Invalid application ID format");
        }
        const application = await Application.findById(applicationId).select("student");
        if (!application) {
            return send_error(res, 404, null, "Application not found");
        }
        const hasAccess = await checkApplicationAccess(req.user, application);
        if (!hasAccess) {
            return send_error(res, 403, null, "Forbidden: You do not have access to this application");
        }
        const logs = await ApprovalLog.find({ application: applicationId })
            .populate({
                path: "performedBy",
                select: "email role staffProfile",
                populate: { path: "staffProfile", select: "name designation" }
            })
            .populate("approvalTask", "stageNumber stageName approverRole designation")
            .sort({ actionAt: 1 });
        const history = logs.map((log) => ({
            _id: log._id,
            stageNumber: log.stageNumber,
            stageName: log.approvalTask?.stageName || `Stage ${log.stageNumber}`,
            action: log.action,
            remarks: log.remarks || "",
            timestamp: log.actionAt,
            performedBy: log.performedBy
                ? {
                    _id: log.performedBy._id,
                    email: log.performedBy.email,
                    role: log.performedBy.role,
                    name: log.performedBy.staffProfile?.name || "Admin",
                    designation: log.performedBy.staffProfile?.designation || null
                }
                : null
        }));
        return send_data(res, 200, { history }, "Application approval history fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 6. GET /api/applications/:applicationId/tasks - Get approval stages & statuses (Authorized user)
export const getApplicationTasks = async (req, res) => {
    try {
        const { applicationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(applicationId)) {
            return send_error(res, 400, null, "Invalid application ID format");
        }
        const application = await Application.findById(applicationId).select("student");
        if (!application) {
            return send_error(res, 404, null, "Application not found");
        }
        const hasAccess = await checkApplicationAccess(req.user, application);
        if (!hasAccess) {
            return send_error(res, 403, null, "Forbidden: You do not have access to this application");
        }
        const tasks = await ApprovalTask.find({ application: applicationId })
            .populate("department", "name code")
            .populate({
                path: "actedBy",
                select: "email role staffProfile",
                populate: { path: "staffProfile", select: "name designation" }
            })
            .sort({ stageNumber: 1 });
        return send_data(res, 200, { tasks }, "Application approval tasks fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 7. POST /api/applications/:applicationId/cancel - Cancel eligible application (Student)
export const cancelApplication = async (req, res) => {
    try {
        const { applicationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(applicationId)) {
            return send_error(res, 400, null, "Invalid application ID format");
        }
        const studentProfile = await StudentProfile.findOne({ userId: req.user._id }).select("_id");
        if (!studentProfile) {
            return send_error(res, 404, null, "Student profile not found");
        }
        const application = await Application.findById(applicationId);
        if (!application) {
            return send_error(res, 404, null, "Application not found");
        }
        if (application.student.toString() !== studentProfile._id.toString()) {
            return send_error(res, 403, null, "Forbidden: You can only cancel your own applications");
        }
        // Eligible only while still in initial PENDING state (before any review/approval begins)
        if (application.status !== "PENDING") {
            return send_error(
                res,
                400,
                null,
                `Application cannot be cancelled once it is ${application.status}`
            );
        }
        const hasAnyCompletedStage = await ApprovalTask.exists({
            application: applicationId,
            status: { $in: ["APPROVED", "REJECTED"] }
        });
        if (hasAnyCompletedStage) {
            return send_error(
                res,
                400,
                null,
                "Application cannot be cancelled after an approval stage has already been processed"
            );
        }
        application.status = "CANCELLED";
        application.completedAt = new Date();
        await application.save();
        await ApprovalTask.updateMany(
            { application: applicationId, status: { $in: ["PENDING", "WAITING"] } },
            { $set: { status: "CANCELLED" } }
        );
        return send_data(res, 200, { application }, "Application cancelled successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};