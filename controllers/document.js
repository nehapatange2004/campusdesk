import mongoose from "mongoose";
import Document from "../models/Document.js";
import FieldType from "../models/FieldType.js";
import Department from "../models/Department.js";
import Application from "../models/Application.js";
import constants from "../config/constants.json" with { type: "json" };
import { send_data, send_error } from "../utils/send_response.js";

const ALLOWED_STUDENT_PROFILE_KEYS = [
    "name",
    "phone",
    "prn",
    "departmentId",
    "currentYear",
    "admissionYear",
    "passoutYear",
    "email"
];

// Helper: Validate and sanitize formFields array
const validateFormFields = async (formFields) => {
    if (!Array.isArray(formFields)) {
        return { error: "formFields must be an array" };
    }

    const seenKeys = new Set();
    const fieldTypeIds = [];

    for (let i = 0; i < formFields.length; i++) {
        const field = formFields[i];
        const cleanKey = typeof field.fieldKey === "string" ? field.fieldKey.trim() : "";
        const cleanLabel = typeof field.label === "string" ? field.label.trim() : "";

        if (!cleanKey || !cleanLabel) {
            return { error: `Form field at index ${i} must have a valid fieldKey and label` };
        }

        if (seenKeys.has(cleanKey)) {
            return { error: `Duplicate fieldKey "${cleanKey}" found in formFields` };
        }
        seenKeys.add(cleanKey);

        if (!field.fieldType || !mongoose.Types.ObjectId.isValid(field.fieldType)) {
            return { error: `Invalid fieldType ID for field "${cleanKey}"` };
        }
        fieldTypeIds.push(field.fieldType.toString());

        const source = field.source || "manual";
        if (!["manual", "studentProfile"].includes(source)) {
            return { error: `Invalid source "${source}" for field "${cleanKey}"` };
        }

        if (source === "studentProfile") {
            if (!field.sourceKey || !ALLOWED_STUDENT_PROFILE_KEYS.includes(field.sourceKey)) {
                return {
                    error: `Field "${cleanKey}" with source "studentProfile" requires a valid sourceKey (${ALLOWED_STUDENT_PROFILE_KEYS.join(", ")})`
                };
            }
        }
    }

    // Fetch all referenced FieldTypes in a single query
    const uniqueTypeIds = [...new Set(fieldTypeIds)];
    const dbFieldTypes = await FieldType.find({
        _id: { $in: uniqueTypeIds },
        isActive: true
    });

    if (dbFieldTypes.length !== uniqueTypeIds.length) {
        return { error: "One or more referenced fieldTypes do not exist or are inactive" };
    }

    const fieldTypeMap = new Map(dbFieldTypes.map((ft) => [ft._id.toString(), ft]));
    const sanitizedFields = [];

    for (const field of formFields) {
        const cleanKey = field.fieldKey.trim();
        const ftDoc = fieldTypeMap.get(field.fieldType.toString());
        const cleanOptions = Array.isArray(field.options)
            ? field.options.map((opt) => String(opt).trim()).filter(Boolean)
            : [];

        if (ftDoc.inputType === "select" && cleanOptions.length === 0) {
            return { error: `Select field "${cleanKey}" must provide at least one option` };
        }

        sanitizedFields.push({
            fieldKey: cleanKey,
            label: field.label.trim(),
            fieldType: field.fieldType,
            required: typeof field.required === "boolean" ? field.required : true,
            options: cleanOptions,
            source: field.source || "manual",
            ...(field.source === "studentProfile" && { sourceKey: field.sourceKey.trim() })
        });
    }

    return { sanitizedFields };
};

// Helper: Validate and sanitize approvalWorkflow array
// Helper: Validate and sanitize approvalWorkflow array
const validateApprovalWorkflow = async (approvalWorkflow, deliveryMode) => {
    if (!Array.isArray(approvalWorkflow)) {
        return { error: "approvalWorkflow must be an array" };
    }

    // Allow 0-stage workflow ONLY for pre-printed university HARD_COPY documents
    if (approvalWorkflow.length === 0) {
        if (deliveryMode === "HARD_COPY") {
            return { sanitizedWorkflow: [] };
        }
        return {
            error: "approvalWorkflow must be a non-empty array unless deliveryMode is HARD_COPY"
        };
    }

    // Sort by stageNumber to verify sequential 1..N ordering
    const sortedStages = [...approvalWorkflow].sort(
        (a, b) => Number(a.stageNumber) - Number(b.stageNumber)
    );

    const specificDeptIds = [];

    for (let i = 0; i < sortedStages.length; i++) {
        const stage = sortedStages[i];
        const expectedStageNum = i + 1;

        if (Number(stage.stageNumber) !== expectedStageNum) {
            return {
                error: `Workflow stageNumber values must be sequential starting from 1 (expected stage ${expectedStageNum})`
            };
        }

        if (typeof stage.stageName !== "string" || !stage.stageName.trim()) {
            return { error: `Stage ${expectedStageNum} must have a valid stageName` };
        }

        if (!["admin", "staff"].includes(stage.approverRole)) {
            return { error: `Stage ${expectedStageNum} has invalid approverRole` };
        }

        if (stage.approverRole === "staff") {
            if (!stage.designation || !constants["designations"].includes(stage.designation)) {
                return { error: `Stage ${expectedStageNum} requires a valid staff designation` };
            }
        }

        if (!["studentDepartment", "college", "specificDepartment"].includes(stage.departmentScope)) {
            return { error: `Stage ${expectedStageNum} has invalid departmentScope` };
        }

        if (stage.departmentScope === "specificDepartment") {
            if (!stage.department || !mongoose.Types.ObjectId.isValid(stage.department)) {
                return {
                    error: `Stage ${expectedStageNum} requires a valid department ID when departmentScope is "specificDepartment"`
                };
            }
            specificDeptIds.push(stage.department.toString());
        }
    }

    if (specificDeptIds.length > 0) {
        const uniqueDeptIds = [...new Set(specificDeptIds)];
        const existingDeptsCount = await Department.countDocuments({
            _id: { $in: uniqueDeptIds }
        });
        if (existingDeptsCount !== uniqueDeptIds.length) {
            return { error: "One or more departments referenced in approvalWorkflow do not exist" };
        }
    }

    const sanitizedWorkflow = sortedStages.map((stage) => ({
        stageNumber: Number(stage.stageNumber),
        stageName: stage.stageName.trim(),
        approverRole: stage.approverRole,
        ...(stage.approverRole === "staff" && { designation: stage.designation }),
        departmentScope: stage.departmentScope,
        ...(stage.departmentScope === "specificDepartment" && { department: stage.department }),
        approvalRule: "ANY"
    }));

    return { sanitizedWorkflow };
};

// 1. POST /api/documents - Create new document configuration (Admin)
export const createDocument = async (req, res) => {
    try {
        const {
            name,
            code,
            description,
            formFields = [],
            approvalWorkflow = [],
            deliveryMode,
            isActive
        } = req.body;

        const cleanName = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
        const cleanCode = typeof code === "string" ? code.trim().toUpperCase() : "";

        if (!cleanName || !cleanCode) {
            return send_error(res, 400, null, "Document name and code are required");
        }

        if (deliveryMode && !["SOFT_COPY", "HARD_COPY"].includes(deliveryMode)) {
            return send_error(res, 400, null, "deliveryMode must be either SOFT_COPY or HARD_COPY");
        }

        const escapedName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const existingDoc = await Document.findOne({
            $or: [
                { name: { $regex: new RegExp(`^${escapedName}$`, "i") } },
                { code: cleanCode }
            ]
        });

        if (existingDoc) {
            return send_error(res, 409, null, "Document with this name or code already exists");
        }

        const { sanitizedFields, error: fieldsError } = await validateFormFields(formFields);
        if (fieldsError) {
            return send_error(res, 400, null, fieldsError);
        }

        const { sanitizedWorkflow, error: workflowError } = await validateApprovalWorkflow(
            approvalWorkflow,
            deliveryMode
        );
        if (workflowError) {
            return send_error(res, 400, null, workflowError);
        }

        const newDocument = await Document.create({
            name: cleanName,
            code: cleanCode,
            description: typeof description === "string" ? description.trim() : "",
            formFields: sanitizedFields,
            approvalWorkflow: sanitizedWorkflow,
            ...(deliveryMode && { deliveryMode }),
            ...(typeof isActive === "boolean" && { isActive })
        });

        return send_data(res, 201, { document: newDocument }, "Document configuration created successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 4. PUT /api/documents/:documentId - Update document configuration (Admin)
export const updateDocument = async (req, res) => {
    try {
        const { documentId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(documentId)) {
            return send_error(res, 400, null, "Invalid document ID format");
        }

        const existingDoc = await Document.findById(documentId);
        if (!existingDoc) {
            return send_error(res, 404, null, "Document not found");
        }

        // Check if locked explicitly or if applications already reference this document
        const hasApplications = existingDoc.isLocked
            ? true
            : Boolean(await Application.exists({ document: documentId }));

        const {
            name,
            code,
            description,
            formFields,
            approvalWorkflow,
            deliveryMode,
            isActive
        } = req.body;

        // Block breaking structural changes if applications exist
        if (hasApplications) {
            const attemptingStructuralChange =
                code !== undefined ||
                formFields !== undefined ||
                approvalWorkflow !== undefined ||
                deliveryMode !== undefined;

            if (attemptingStructuralChange) {
                if (!existingDoc.isLocked) {
                    existingDoc.isLocked = true;
                    await existingDoc.save();
                }
                return send_error(
                    res,
                    403,
                    null,
                    "Document configuration is locked because applications have already been submitted. Only name, description, or status can be updated."
                );
            }
        }

        const updates = {};

        if (typeof name === "string" && name.trim()) {
            const cleanName = name.trim().replace(/\s+/g, " ");
            const escapedName = cleanName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const duplicateName = await Document.findOne({
                _id: { $ne: documentId },
                name: { $regex: new RegExp(`^${escapedName}$`, "i") }
            });
            if (duplicateName) {
                return send_error(res, 409, null, "Another document already uses this name");
            }
            updates.name = cleanName;
        }

        if (typeof code === "string" && code.trim()) {
            const cleanCode = code.trim().toUpperCase();
            const duplicateCode = await Document.findOne({
                _id: { $ne: documentId },
                code: cleanCode
            });
            if (duplicateCode) {
                return send_error(res, 409, null, "Another document already uses this code");
            }
            updates.code = cleanCode;
        }

        if (typeof description === "string") {
            updates.description = description.trim();
        }

        if (deliveryMode !== undefined) {
            if (!["SOFT_COPY", "HARD_COPY"].includes(deliveryMode)) {
                return send_error(res, 400, null, "deliveryMode must be either SOFT_COPY or HARD_COPY");
            }
            updates.deliveryMode = deliveryMode;
        }

        if (typeof isActive === "boolean") {
            updates.isActive = isActive;
        }

        if (formFields !== undefined) {
            const { sanitizedFields, error: fieldsError } = await validateFormFields(formFields);
            if (fieldsError) {
                return send_error(res, 400, null, fieldsError);
            }
            updates.formFields = sanitizedFields;
        }

        if (approvalWorkflow !== undefined) {
            const effectiveDeliveryMode = deliveryMode ?? existingDoc.deliveryMode;
            const { sanitizedWorkflow, error: workflowError } = await validateApprovalWorkflow(
                approvalWorkflow,
                effectiveDeliveryMode
            );
            if (workflowError) {
                return send_error(res, 400, null, workflowError);
            }
            updates.approvalWorkflow = sanitizedWorkflow;
        }

        if (Object.keys(updates).length === 0) {
            return send_error(res, 400, null, "No valid fields provided for update");
        }

        const updatedDocument = await Document.findByIdAndUpdate(
            documentId,
            { $set: updates },
            { returnDocument: "after", runValidators: true }
        )
            .populate("formFields.fieldType", "name inputType validation isActive")
            .populate("approvalWorkflow.department", "name code isActive");
        return send_data(res, 200, { document: updatedDocument }, "Document configuration updated successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// GET /api/documents - List available document types (Authenticated)
// Students/Staff see only active documents without internal htmlTemplate or approvalWorkflow
export const getAllDocuments = async (req, res) => {
    try {
        const isAdminUser = req.user?.role === "admin";
        const { search, isActive } = req.query;

        const filter = {};

        if (!isAdminUser) {
            filter.isActive = true;
        } else if (isActive === "true" || isActive === "false") {
            filter.isActive = isActive === "true";
        }

        if (typeof search === "string" && search.trim()) {
            const escapedSearch = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const searchRegex = new RegExp(escapedSearch, "i");
            filter.$or = [
                { name: searchRegex },
                { code: searchRegex },
                { description: searchRegex }
            ];
        }

        let query = Document.find(filter).sort({ createdAt: -1 });
        if (!isAdminUser) {
            // Hide internal template, workflow, and raw schema internals from students
            query = query.select("name code description deliveryMode isActive createdAt updatedAt");
        } else {
            query = query
                .select("-htmlTemplate") // Exclude bulky HTML string from list view; fetch in GET /:documentId
                .populate("approvalWorkflow.department", "name code");
        }
        const documents = await query;
        return send_data(res, 200, { documents }, "Documents fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// GET /api/documents/:documentId - Get complete document configuration (Admin)
export const getDocumentById = async (req, res) => {
    try {
        const { documentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(documentId)) {
            return send_error(res, 400, null, "Invalid document ID format");
        }
        const document = await Document.findById(documentId)
            .populate("formFields.fieldType", "name inputType validation isActive")
            .populate("approvalWorkflow.department", "name code isActive");
        if (!document) {
            return send_error(res, 404, null, "Document not found");
        }
        return send_data(res, 200, { document }, "Document configuration fetched successfully");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// PATCH /api/documents/:documentId/status - Activate/deactivate document type (Admin)
export const updateDocumentStatus = async (req, res) => {
    try {
        const { documentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(documentId)) {
            return send_error(res, 400, null, "Invalid document ID format");
        }
        const document = await Document.findById(documentId);
        if (!document) {
            return send_error(res, 404, null, "Document not found");
        }
        document.isActive = typeof req.body.isActive === "boolean"
            ? req.body.isActive
            : !document.isActive;
        await document.save();
        return send_data(
            res,
            200,
            {
                documentId: document._id,
                isActive: document.isActive
            },
            `Document ${document.isActive ? "activated" : "deactivated"} successfully`
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// GET /api/documents/:documentId/form - Get student-facing dynamic form (Student)
export const getDocumentFormForStudent = async (req, res) => {
    try {
        const { documentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(documentId)) {
            return send_error(res, 400, null, "Invalid document ID format");
        }
        const document = await Document.findOne({
            _id: documentId,
            isActive: true
        })
            .select("name code description deliveryMode formFields")
            .populate("formFields.fieldType", "name inputType validation isActive");
        if (!document) {
            return send_error(res, 404, null, "Document not found or currently unavailable");
        }
        // Format fields cleanly for frontend dynamic form rendering
        const formattedFields = document.formFields.map((field) => ({
            fieldKey: field.fieldKey,
            label: field.label,
            required: field.required,
            options: field.options || [],
            source: field.source,
            sourceKey: field.sourceKey || null,
            fieldType: field.fieldType
                ? {
                    _id: field.fieldType._id,
                    name: field.fieldType.name,
                    inputType: field.fieldType.inputType,
                    validation: field.fieldType.validation || {}
                }
                : null
        }));
        return send_data(
            res,
            200,
            {
                document: {
                    _id: document._id,
                    name: document.name,
                    code: document.code,
                    description: document.description,
                    deliveryMode: document.deliveryMode,
                    formFields: formattedFields
                }
            },
            "Student application form fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};