import crypto from "crypto";
import mongoose from "mongoose";
import QRCode from "qrcode";
import PDFDocument from "pdfkit";
import Application from "../models/Application.js";
import IssuedDocument from "../models/IssuedDocument.js";
import StudentProfile from "../models/StudentProfile.js";
import StaffProfile from "../models/StaffProfile.js";
import ApprovalTask from "../models/ApprovalTask.js";
import { uploadBufferToCloudinary } from "../config/cloudinary.js";
import { send_data, send_error } from "../utils/send_response.js";

// Helper: Generate readable official certificate number (e.g., BONAFIDE-2026-A1B2C3)
const generateDocumentNumber = (docCode = "CERT") => {
    const year = new Date().getFullYear();
    const randomHex = crypto.randomBytes(3).toString("hex").toUpperCase();
    return `${docCode}-${year}-${randomHex}`;
};

// Helper: Escape HTML special characters when injecting user-submitted values
const escapeHtml = (val) => {
    if (val === null || val === undefined) return "";
    return String(val)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
};

// Helper: Generate A4 Certificate PDF Buffer directly using PDFKit (Vercel-safe & fast)
// Helper: Generate Formal A4 Institutional Certificate PDF Buffer using PDFKit
const buildCertificatePdfBuffer = async ({
    application,
    student,
    document,
    documentNumber,
    verificationId,
    issuedAt
}) => {
    const verifyUrl = `${process.env.CLIENT_URL || "http://localhost:5173"}/issued-document/verify/${documentNumber}`;
    const qrBuffer = await QRCode.toBuffer(verifyUrl, {
        width: 140,
        margin: 1,
        color: {
            dark: "#1e3a5f",
            light: "#ffffff"
        }
    });

    const formattedDate = new Date(issuedAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });

    const collegeName = (
        process.env.COLLEGE_NAME || "SINHGAD ACADEMY OF ENGINEERING"
    ).toUpperCase();
    const collegeSubtitle =
        process.env.COLLEGE_SUBTITLE ||
        "Approved by AICTE • Affiliated to Savitribai Phule Pune University";
    const collegeAddress =
        process.env.COLLEGE_ADDRESS || "Office of Academic Administration & Student Records";

    const formDataObj =
        application.formData instanceof Map
            ? Object.fromEntries(application.formData.entries())
            : application.formData || {};

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: "A4", margin: 45 });
        const chunks = [];

        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("end", () => resolve(Buffer.concat(chunks)));
        doc.on("error", reject);

        const pageWidth = doc.page.width;
        const pageHeight = doc.page.height;
        const navy = "#1e3a5f";
        const gold = "#b45309";
        const darkText = "#111827";
        const mutedText = "#4b5563";

        // 1. Classic Double-Line Institutional Frame
        doc.rect(24, 24, pageWidth - 48, pageHeight - 48)
            .lineWidth(2.2)
            .stroke(navy);

        doc.rect(30, 30, pageWidth - 60, pageHeight - 60)
            .lineWidth(0.8)
            .stroke(gold);

        // 2. Top Centered College Header
        doc.font("Times-Bold")
            .fontSize(17)
            .fillColor(navy)
            .text(collegeName, 45, 48, {
                width: pageWidth - 90,
                align: "center",
                characterSpacing: 0.6
            });

        doc.font("Times-Italic")
            .fontSize(9.5)
            .fillColor(mutedText)
            .text(collegeSubtitle, 45, doc.y + 3, {
                width: pageWidth - 90,
                align: "center"
            });

        doc.font("Times-Roman")
            .fontSize(9)
            .fillColor(mutedText)
            .text(collegeAddress, 45, doc.y + 2, {
                width: pageWidth - 90,
                align: "center"
            });

        // Decorative header rule (navy + thin gold line)
        const headerBottomY = doc.y + 10;
        doc.moveTo(45, headerBottomY)
            .lineTo(pageWidth - 45, headerBottomY)
            .lineWidth(1.5)
            .stroke(navy);
        doc.moveTo(45, headerBottomY + 3)
            .lineTo(pageWidth - 45, headerBottomY + 3)
            .lineWidth(0.6)
            .stroke(gold);

        // 3. Certificate Reference No (Left) & Date of Issue (Right)
        const metaY = headerBottomY + 14;
        doc.font("Times-Roman")
            .fontSize(10.5)
            .fillColor(mutedText)
            .text("Ref / Certificate No: ", 50, metaY, { continued: true })
            .font("Times-Bold")
            .fillColor(darkText)
            .text(documentNumber);

        doc.font("Times-Roman")
            .fontSize(10.5)
            .fillColor(mutedText)
            .font("Times-Bold")
            .fillColor(darkText)
            .text(formattedDate);

        // 4. Centered Formal Certificate Title
        const titleY = metaY + 32;
        const docTitle = document.name.toUpperCase();
        doc.font("Times-Bold")
            .fontSize(16)
            .fillColor(navy)
            .text(docTitle, 50, titleY, {
                width: pageWidth - 100,
                align: "center",
                characterSpacing: 0.8
            });

        // Centered short gold underline beneath certificate title
        const titleWidth = Math.min(doc.widthOfString(docTitle) + 30, 340);
        const titleLineX = (pageWidth - titleWidth) / 2;
        const titleLineY = doc.y + 4;
        doc.moveTo(titleLineX, titleLineY)
            .lineTo(titleLineX + titleWidth, titleLineY)
            .lineWidth(1.2)
            .stroke(gold);

        // 5. Formal Declaration Paragraph
        const deptText = student.departmentId?.name
            ? `, Department of ${student.departmentId.name}`
            : "";

        doc.font("Times-Roman")
            .fontSize(12)
            .fillColor(darkText)
            .text(
                `This is to certify that ${student.name} (PRN: ${student.prn}${deptText}) is a bonafide student of this institution. The particulars recorded below were submitted by the applicant, scrutinized against official institutional records, and duly verified and approved by the competent college authorities.`,
                52,
                titleLineY + 18,
                {
                    width: pageWidth - 104,
                    align: "justify",
                    lineGap: 4
                }
            );

        // 6. Particulars Table (Standard Fields + Consolidated Verified Documents)
        let currentY = doc.y + 18;
        const configuredFields = Array.isArray(document.formFields) ? document.formFields : [];
        const labelColWidth = 190;
        const valueColWidth = pageWidth - 104 - labelColWidth;

        const standardRows = [];
        const verifiedDocLabels = [];

        for (const field of configuredFields) {
            let rawVal = formDataObj[field.fieldKey];

            const isFileField =
                field.fieldType?.inputType === "file" ||
                (rawVal && typeof rawVal === "object" && Boolean(rawVal.url));

            if (isFileField) {
                if (rawVal && typeof rawVal === "object" && rawVal.url) {
                    verifiedDocLabels.push(field.label);
                }
                continue;
            }

            if (field.source === "studentProfile" && field.sourceKey === "departmentId") {
                rawVal = student.departmentId?.name || rawVal;
            }

            let displayVal = "—";
            if (typeof rawVal === "boolean") {
                displayVal = rawVal ? "Yes" : "No";
            } else if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "") {
                displayVal = String(rawVal);
            }

            // Title-case field label cleanly if typed in lowercase (e.g. "name" -> "Name")
            const formattedLabel =
                field.label.charAt(0).toUpperCase() + field.label.slice(1);

            standardRows.push({
                label: formattedLabel,
                value: displayVal
            });
        }

        if (verifiedDocLabels.length > 0) {
            standardRows.push({
                label: "Verified Supporting Documents",
                value: verifiedDocLabels.join(", ")
            });
        }

        // Table Header Bar
        doc.rect(52, currentY, pageWidth - 104, 24).fill(navy);
        doc.font("Times-Bold")
            .fontSize(10)
            .fillColor("#ffffff")
            .text("VERIFIED PARTICULARS", 62, currentY + 7);
        currentY += 24;

        for (const row of standardRows) {
            const rowHeight = Math.max(
                26,
                doc.heightOfString(row.value, { width: valueColWidth - 18 }) + 12
            );

            doc.rect(52, currentY, labelColWidth, rowHeight)
                .fillAndStroke("#f8fafc", "#cbd5e1");
            doc.rect(52 + labelColWidth, currentY, valueColWidth, rowHeight)
                .stroke("#cbd5e1");

            doc.font("Times-Bold")
                .fontSize(11)
                .fillColor(navy)
                .text(row.label, 62, currentY + 7, { width: labelColWidth - 18 });

            doc.font("Times-Roman")
                .fontSize(11)
                .fillColor(darkText)
                .text(row.value, 52 + labelColWidth + 10, currentY + 7, {
                    width: valueColWidth - 18
                });

            currentY += rowHeight;
        }

        // 7. Closing Attestation Statement
        currentY += 16;
        doc.font("Times-Italic")
            .fontSize(10.5)
            .fillColor(mutedText)
            .text(
                "This certificate is digitally generated and authenticated by the institution. Its authenticity may be independently verified online using the QR code or unique Verification ID below.",
                52,
                currentY,
                { width: pageWidth - 104, align: "left", lineGap: 3 }
            );

        // 8. Footer: QR + Verification ID (Left) | Official Circular Stamp (Center) | Signatory (Right)
        const footerY = Math.max(doc.y + 24, pageHeight - 185);
        doc.moveTo(45, footerY)
            .lineTo(pageWidth - 45, footerY)
            .lineWidth(0.8)
            .stroke("#cbd5e1");

        // Left: QR Code & Clean Non-Overlapping Verification ID
        doc.image(qrBuffer, 78, footerY + 12, { width: 82, height: 82 });

        
        // Center-Right: Official Circular Vector Seal / Stamp
        const stampCenterX = pageWidth - 265;
        const stampCenterY = footerY + 62;
        doc.save();
        doc.rotate(-12, { origin: [stampCenterX, stampCenterY] });
        // Double concentric stamp rings
        doc.circle(stampCenterX, stampCenterY, 42)
            .lineWidth(1.8)
            .strokeOpacity(0.75)
            .stroke(navy);
        doc.circle(stampCenterX, stampCenterY, 37)
            .lineWidth(0.7)
            .strokeOpacity(0.75)
            .stroke(navy);
        doc.font("Times-Bold")
            .fontSize(6.5)
            .fillColor(navy)
            .fillOpacity(0.8)
            .text("OFFICIAL INSTITUTIONAL SEAL", stampCenterX - 35, stampCenterY - 22, {
                width: 70,
                align: "center"
            });
        doc.font("Times-Bold")
            .fontSize(8)
            .fillColor(gold)
            .fillOpacity(0.9)
            .text("VERIFIED & ISSUED", stampCenterX - 36, stampCenterY - 5, {
                width: 72,
                align: "center"
            });
        doc.font("Times-Roman")
            .fontSize(6)
            .fillColor(navy)
            .fillOpacity(0.8)
            .text("ACADEMIC REGISTRY", stampCenterX - 35, stampCenterY + 11, {
                width: 70,
                align: "center"
            });
        doc.restore();
        // Right: Authorized Signatory Block
        const sigX = pageWidth - 205;
        doc.font("Times-Italic")
            .fontSize(11)
            .fillColor(navy)
            .text("Digitally Authenticated", sigX, footerY + 52, {
                width: 155,
                align: "center"
            });
        doc.moveTo(sigX + 10, footerY + 72)
            .lineTo(pageWidth - 55, footerY + 72)
            .lineWidth(1)
            .stroke(darkText);
        doc.font("Times-Bold")
            .fontSize(10.5)
            .fillColor(darkText)
            .text("Authorized Signatory", sigX, footerY + 78, {
                width: 155,
                align: "center"
            });
        doc.font("Times-Roman")
            .fontSize(8.5)
            .fillColor(mutedText)
            .text("Registrar / Controller of Examinations", sigX, footerY + 92, {
                width: 155,
                align: "center"
            });
        doc.end();
    });
};

// Helper: Check if user is an authorized issuer (Admin or Staff assigned to the application's workflow)
const checkAuthorizedIssuer = async (user, application) => {
    if (!user || !application) return false;
    if (user.role === "admin") return true;

    if (user.role === "staff") {
        const staffProfile = await StaffProfile.findOne({ userId: user._id }).select(
            "departmentId designation"
        );
        if (!staffProfile) return false;

        const hasTaskInApp = await ApprovalTask.exists({
            application: application._id,
            approverRole: "staff",
            designation: staffProfile.designation,
            $or: [{ department: null }, { department: staffProfile.departmentId }]
        });

        return Boolean(hasTaskInApp);
    }

    return false;
};

// Helper: Check if user can view/download a specific IssuedDocument
const checkIssuedDocAccess = async (user, issuedDoc) => {
    if (!user || !issuedDoc) return false;
    if (user.role === "admin") return true;

    const application = issuedDoc.application?._id
        ? issuedDoc.application
        : await Application.findById(issuedDoc.application);

    if (!application) return false;

    if (user.role === "student") {
        const studentProfile = await StudentProfile.findOne({ userId: user._id }).select("_id");
        if (!studentProfile) return false;
        const appStudentId = application.student?._id
            ? application.student._id.toString()
            : application.student.toString();
        return appStudentId === studentProfile._id.toString();
    }

    if (user.role === "staff") {
        return checkAuthorizedIssuer(user, application);
    }

    return false;
};

// 1. POST /api/issuance/applications/:applicationId/soft-copy - Generate & issue PDF (Authorized issuer)
export const issueSoftCopy = async (req, res) => {
    try {
        const { applicationId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(applicationId)) {
            return send_error(res, 400, null, "Invalid application ID format");
        }

        const application = await Application.findById(applicationId)
            .populate({
                path: "student",
                populate: [
                    { path: "departmentId", select: "name code" },
                    { path: "userId", select: "email" }
                ]
            })
            .populate({
                path: "document",
                populate: { path: "formFields.fieldType", select: "inputType" }
            });


        if (!application) {
            return send_error(res, 404, null, "Application not found");
        }

        const isAuthorized = await checkAuthorizedIssuer(req.user, application);
        if (!isAuthorized) {
            return send_error(res, 403, null, "Forbidden: You are not authorized to issue this document");
        }

        if (application.deliveryMode !== "SOFT_COPY") {
            return send_error(
                res,
                400,
                null,
                "This application requested HARD_COPY delivery. Use the hard-copy issuance endpoint."
            );
        }

        if (application.status !== "APPROVED") {
            return send_error(
                res,
                400,
                null,
                `Application must be APPROVED before issuance (current status: ${application.status})`
            );
        }

        const existingIssued = await IssuedDocument.findOne({ application: applicationId });
        if (existingIssued) {
            return send_error(res, 409, null, "A document has already been issued for this application");
        }

        const now = new Date();
        const documentNumber = generateDocumentNumber(application.document?.code || "CERT");
        const verificationId = crypto.randomUUID();

        // Generate A4 PDF buffer directly (fast & Vercel-compatible)
        const pdfBuffer = await buildCertificatePdfBuffer({
            application,
            student: application.student,
            document: application.document,
            documentNumber,
            verificationId,
            issuedAt: now
        });


        // 4. Upload PDF to Cloudinary
        const cloudResult = await uploadBufferToCloudinary(pdfBuffer, {
            folder: `campusdesk/certflow/issued/${application.student.prn}`,
            public_id: `${documentNumber}_${verificationId}`
        });
        // 5. Create IssuedDocument record
        console.log(`File uploaded in issueSoftCopy at controller issuance: ${cloudResult.secure_url}`)
        const issuedDocument = await IssuedDocument.create({
            application: application._id,
            documentNumber,
            verificationId,
            fileUrl: cloudResult.secure_url,
            cloudinaryPublicId: cloudResult.public_id,
            issuedAt: now,
            status: "VALID"
        });
        // 6. Update application status to ISSUED
        application.status = "ISSUED";
        application.issuedDocument = issuedDocument._id;
        application.completedAt = now;
        await application.save();
        return send_data(
            res,
            201,
            {
                issuedDocument,
                application
            },
            "Soft-copy certificate generated and issued successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 2. POST /api/issuance/applications/:applicationId/hard-copy - Mark ready for collection (Authorized issuer)
export const issueHardCopy = async (req, res) => {
    try {
        const { applicationId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(applicationId)) {
            return send_error(res, 400, null, "Invalid application ID format");
        }
        const application = await Application.findById(applicationId).populate("document", "code name");
        if (!application) {
            return send_error(res, 404, null, "Application not found");
        }
        const isAuthorized = await checkAuthorizedIssuer(req.user, application);
        if (!isAuthorized) {
            return send_error(res, 403, null, "Forbidden: You are not authorized to process this document");
        }
        if (application.deliveryMode !== "HARD_COPY") {
            return send_error(
                res,
                400,
                null,
                "This application requested SOFT_COPY delivery. Use the soft-copy issuance endpoint."
            );
        }
        if (application.status !== "APPROVED") {
            return send_error(
                res,
                400,
                null,
                `Application must be APPROVED before marking ready for collection (current status: ${application.status})`
            );
        }
        const existingIssued = await IssuedDocument.findOne({ application: applicationId });
        if (existingIssued) {
            return send_error(res, 409, null, "An issued document record already exists for this application");
        }
        const now = new Date();
        const documentNumber = generateDocumentNumber(application.document?.code || "CERT");
        const verificationId = crypto.randomUUID();
        // 1 & 2. Create IssuedDocument record (deliveryMode is tracked on Application)
        const issuedDocument = await IssuedDocument.create({
            application: application._id,
            documentNumber,
            verificationId,
            issuedAt: now,
            status: "VALID",
            collectionOTP: null
        });
        // 3. Set application status to AWAITING_COLLECTION
        application.status = "AWAITING_COLLECTION";
        application.issuedDocument = issuedDocument._id;
        await application.save();
        return send_data(
            res,
            201,
            {
                issuedDocument,
                application
            },
            "Hard-copy certificate marked ready for collection. Student can now generate collection OTP."
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};


// Helper: Find IssuedDocument by _id, documentNumber (e.g., BON-2026-A1B2C3), or Application _id
const findIssuedDocumentByIdentifier = async (identifier) => {
    const cleanId = typeof identifier === "string" ? identifier.trim() : "";
    if (!cleanId) return null;

    const orConditions = [{ documentNumber: cleanId.toUpperCase() }];

    if (mongoose.Types.ObjectId.isValid(cleanId)) {
        orConditions.push({ _id: cleanId });
        orConditions.push({ application: cleanId });
    }

    return IssuedDocument.findOne({ $or: orConditions }).populate("application");
};

// 3. POST /api/issuance/:issuedDocumentId/generate-otp - Student generates 30-min collection OTP (Student)
export const generateCollectionOtp = async (req, res) => {
    try {
        const { issuedDocumentId } = req.params;

        const studentProfile = await StudentProfile.findOne({ userId: req.user._id }).select("_id");
        if (!studentProfile) {
            return send_error(res, 404, null, "Student profile not found");
        }

        const issuedDoc = await findIssuedDocumentByIdentifier(issuedDocumentId);
        if (!issuedDoc || !issuedDoc.application) {
            return send_error(res, 404, null, "Issued document not found");
        }

        if (issuedDoc.application.student.toString() !== studentProfile._id.toString()) {
            return send_error(res, 403, null, "Forbidden: You can only generate an OTP for your own document");
        }

        if (issuedDoc.application.deliveryMode !== "HARD_COPY") {
            return send_error(res, 400, null, "Collection OTP is only applicable for HARD_COPY documents");
        }

        if (issuedDoc.application.status !== "AWAITING_COLLECTION") {
            return send_error(
                res,
                400,
                null,
                `Document is not awaiting collection (current status: ${issuedDoc.application.status})`
            );
        }

        // Generate 6-digit OTP & store hash:expiresAt:attempts in collectionOTP string field
        const plainOtp = crypto.randomInt(100000, 999999).toString();
        const otpHash = crypto.createHash("sha256").update(plainOtp).digest("hex");
        const expiresAt = Date.now() + 30 * 60 * 1000; // 30 minutes

        issuedDoc.collectionOTP = `${otpHash}:${expiresAt}:0`;
        await issuedDoc.save();

        return send_data(
            res,
            200,
            {
                issuedDocumentId: issuedDoc._id,
                documentNumber: issuedDoc.documentNumber,
                otp: plainOtp,
                expiresAt: new Date(expiresAt)
            },
            "Collection OTP generated successfully. Present this code at the counter within 30 minutes."
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 4. POST /api/issuance/:issuedDocumentId/verify-otp - Verify OTP at counter & mark COLLECTED (Authorized issuer)
export const verifyCollectionOtp = async (req, res) => {
    try {
        const { issuedDocumentId } = req.params;
        const rawOtp = typeof req.body?.otp === "string"
            ? req.body.otp.trim()
            : String(req.body?.otp || "").trim();

        if (!/^\d{6}$/.test(rawOtp)) {
            return send_error(res, 400, null, "A valid 6-digit OTP is required");
        }

        const issuedDoc = await findIssuedDocumentByIdentifier(issuedDocumentId);
        if (!issuedDoc || !issuedDoc.application) {
            return send_error(res, 404, null, "Issued document not found");
        }

        // const isAuthorized = await checkAuthorizedIssuer(req.user, issuedDoc.application);
        // if (!isAuthorized) {
        //     return send_error(res, 403, null, "Forbidden: You are not authorized to verify collection");
        // }

        if (issuedDoc.application.status !== "AWAITING_COLLECTION") {
            return send_error(
                res,
                400,
                null,
                `Application is not awaiting collection (current status: ${issuedDoc.application.status})`
            );
        }

        if (!issuedDoc.collectionOTP) {
            return send_error(res, 400, null, "No active OTP found. Ask the student to generate an OTP first.");
        }

        const [storedHash, expiresAtStr, attemptsStr] = issuedDoc.collectionOTP.split(":");
        const expiresAt = Number(expiresAtStr);
        const attempts = Number(attemptsStr || 0);

        if (attempts >= 5) {
            issuedDoc.collectionOTP = null;
            await issuedDoc.save();
            return send_error(res, 429, null, "Too many failed attempts. Ask the student to generate a new OTP.");
        }

        if (Date.now() > expiresAt) {
            issuedDoc.collectionOTP = null;
            await issuedDoc.save();
            return send_error(res, 400, null, "OTP has expired. Ask the student to generate a new OTP.");
        }

        const incomingHash = crypto.createHash("sha256").update(rawOtp).digest("hex");

        if (incomingHash !== storedHash) {
            issuedDoc.collectionOTP = `${storedHash}:${expiresAt}:${attempts + 1}`;
            await issuedDoc.save();
            return send_error(res, 400, null, `Invalid OTP. ${4 - attempts} attempt(s) remaining.`);
        }

        // OTP matched: clear OTP and mark application as COLLECTED
        issuedDoc.collectionOTP = null;
        await issuedDoc.save();

        const application = await Application.findByIdAndUpdate(
            issuedDoc.application._id,
            {
                $set: {
                    status: "COLLECTED",
                    completedAt: new Date()
                }
            },
            { returnDocument: "after" }
        );

        return send_data(
            res,
            200,
            {
                issuedDocument: issuedDoc,
                application
            },
            "OTP verified successfully. Document marked as COLLECTED."
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// 5. GET /api/issuance/my - Get own issued documents (Student)
export const getMyIssuedDocuments = async (req, res) => {
    try {
        const studentProfile = await StudentProfile.findOne({ userId: req.user._id }).select("_id");
        if (!studentProfile) {
            return send_error(res, 404, null, "Student profile not found");
        }
        const studentAppIds = await Application.distinct("_id", { student: studentProfile._id });
        const issuedDocuments = await IssuedDocument.find({
            application: { $in: studentAppIds }
        })
            .select("-collectionOTP") // Never expose raw OTP hash in list view
            .populate({
                path: "application",
                select: "document deliveryMode status submittedAt completedAt",
                populate: { path: "document", select: "name code description" }
            })
            .sort({ issuedAt: -1 });
        return send_data(
            res,
            200,
            { issuedDocuments },
            "Issued documents fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 6. GET /api/issuance/:issuedDocumentId - Get issued document details (Authorized user)
export const getIssuedDocumentById = async (req, res) => {
    try {
        const { issuedDocumentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(issuedDocumentId)) {
            return send_error(res, 400, null, "Invalid issued document ID format");
        }
        const issuedDocument = await IssuedDocument.findById(issuedDocumentId)
            .select("-collectionOTP")
            .populate({
                path: "application",
                populate: [
                    {
                        path: "student",
                        select: "name prn phone currentYear departmentId",
                        populate: { path: "departmentId", select: "name code" }
                    },
                    { path: "document", select: "name code description deliveryMode" }
                ]
            });
        if (!issuedDocument) {
            return send_error(res, 404, null, "Issued document not found");
        }
        const hasAccess = await checkIssuedDocAccess(req.user, issuedDocument);
        if (!hasAccess) {
            return send_error(res, 403, null, "Forbidden: You do not have access to this issued document");
        }
        return send_data(
            res,
            200,
            { issuedDocument },
            "Issued document details fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 7. GET /api/issuance/:issuedDocumentId/download - Download generated PDF (Authorized user)
export const downloadIssuedDocument = async (req, res) => {
    try {
        const { issuedDocumentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(issuedDocumentId)) {
            return send_error(res, 400, null, "Invalid issued document ID format");
        }
        const issuedDocument = await IssuedDocument.findById(issuedDocumentId).populate("application");
        if (!issuedDocument) {
            return send_error(res, 404, null, "Issued document not found");
        }
        const hasAccess = await checkIssuedDocAccess(req.user, issuedDocument);
        if (!hasAccess) {
            return send_error(res, 403, null, "Forbidden: You do not have access to download this document");
        }
        if (issuedDocument.status === "REVOKED") {
            return send_error(res, 403, null, "This certificate has been revoked and cannot be downloaded");
        }
        if (!issuedDocument.fileUrl) {
            return send_error(
                res,
                404,
                null,
                "No digital PDF file is attached to this issued document (Hard-copy issuance)"
            );
        }
        // Stream PDF from Cloudinary with Content-Disposition: attachment so browser downloads it directly
        const cloudResponse = await fetch(issuedDocument.fileUrl);
        if (!cloudResponse.ok) {
            return send_error(res, 502, null, "Failed to retrieve PDF file from cloud storage");
        }
        const arrayBuffer = await cloudResponse.arrayBuffer();
        const pdfBuffer = Buffer.from(arrayBuffer);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${issuedDocument.documentNumber}.pdf`
        );
        res.setHeader("Content-Length", pdfBuffer.length);
        return res.send(pdfBuffer);
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
// 8. GET /api/issuance/issued/verify/:documentId - Public QR & Document ID verification route
export const verifyIssuedDocumentPublic = async (req, res) => {
    try {
        const { documentId } = req.params;
        const cleanId = typeof documentId === "string" ? documentId.trim() : "";
        if (!cleanId) {
            return send_error(res, 400, null, "Verification ID or Document Number is required");
        }
        // Match by verificationId (UUID from QR), documentNumber (e.g., BONAFIDE-2026-XXXXXX), or _id
        const orConditions = [
            { verificationId: cleanId },
            { documentNumber: cleanId.toUpperCase() }
        ];
        if (mongoose.Types.ObjectId.isValid(cleanId)) {
            orConditions.push({ _id: cleanId });
        }
        const issuedDoc = await IssuedDocument.findOne({ $or: orConditions })
            .select("-collectionOTP -cloudinaryPublicId")
            .populate({
                path: "application",
                select: "student document deliveryMode submittedAt completedAt",
                populate: [
                    {
                        path: "student",
                        select: "name prn departmentId",
                        populate: { path: "departmentId", select: "name code" }
                    },
                    { path: "document", select: "name code" }
                ]
            });
        if (!issuedDoc) {
            return send_error(res, 404, null, "No issued certificate found for the provided verification ID");
        }
        return send_data(
            res,
            200,
            {
                isValid: issuedDoc.status === "VALID",
                status: issuedDoc.status,
                documentNumber: issuedDoc.documentNumber,
                verificationId: issuedDoc.verificationId,
                issuedAt: issuedDoc.issuedAt,
                revokedAt: issuedDoc.revokedAt || null,
                revocationReason: issuedDoc.revocationReason || null,
                fileUrl: issuedDoc.status === "VALID" ? issuedDoc.fileUrl || null : null,
                certificate: {
                    name: issuedDoc.application?.document?.name || null,
                    code: issuedDoc.application?.document?.code || null,
                    deliveryMode: issuedDoc.application?.deliveryMode || null
                },
                student: {
                    name: issuedDoc.application?.student?.name || null,
                    prn: issuedDoc.application?.student?.prn || null,
                    department: issuedDoc.application?.student?.departmentId?.name || null
                }
            },
            issuedDoc.status === "VALID"
                ? "Document verified successfully"
                : "Warning: This certificate has been revoked"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
