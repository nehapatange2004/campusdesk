import crypto from "crypto";
import mongoose from "mongoose";
import QRCode from "qrcode";
import puppeteer from "puppeteer";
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

// Helper: Render standardized college certificate HTML using dynamic formFields & submitted formData
const renderCertificateHtml = async ({
    application,
    student,
    document,
    documentNumber,
    verificationId,
    issuedAt
}) => {
    const verifyUrl = `${process.env.CLIENT_URL || "http://localhost:5173"}/issued-document/verify/${verificationId}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
        width: 140,
        margin: 1
    });

    const formattedDate = new Date(issuedAt).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "long",
        year: "numeric"
    });

    // Convert application.formData (Map or plain object) into a readable lookup
    const formDataObj =
        application.formData instanceof Map
            ? Object.fromEntries(application.formData.entries())
            : application.formData || {};

    // Build table rows from document.formFields using the human-readable labels
    const configuredFields = Array.isArray(document.formFields) ? document.formFields : [];
    const renderedKeys = new Set();
    const detailRows = [];

    for (const field of configuredFields) {
        const key = field.fieldKey;
        renderedKeys.add(key);

        let rawVal = formDataObj[key];

        // Resolve departmentId ObjectId to readable department name if needed
        if (field.source === "studentProfile" && field.sourceKey === "departmentId") {
            rawVal = student.departmentId?.name || rawVal;
        }

        // Format file upload objects cleanly instead of printing [object Object]
        let displayVal = "";
        if (rawVal && typeof rawVal === "object" && rawVal.url) {
            displayVal = escapeHtml(rawVal.originalName || "Attached Document");
        } else if (typeof rawVal === "boolean") {
            displayVal = rawVal ? "Yes" : "No";
        } else if (rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "") {
            displayVal = escapeHtml(rawVal);
        } else {
            displayVal = "—";
        }

        detailRows.push(`
            <tr>
                <td style="padding: 10px 14px; border: 1px solid #d1d5db; background-color: #f9fafb; font-weight: 600; color: #374151; width: 38%;">
                    ${escapeHtml(field.label)}
                </td>
                <td style="padding: 10px 14px; border: 1px solid #d1d5db; color: #111827;">
                    ${displayVal}
                </td>
            </tr>
        `);
    }

    // Fallback: If formFields wasn't populated, render any remaining keys in formData
    if (detailRows.length === 0) {
        for (const [key, rawVal] of Object.entries(formDataObj)) {
            if (renderedKeys.has(key)) continue;
            const displayVal =
                rawVal && typeof rawVal === "object" && rawVal.url
                    ? escapeHtml(rawVal.originalName || "Attached Document")
                    : escapeHtml(rawVal ?? "—");

            detailRows.push(`
                <tr>
                    <td style="padding: 10px 14px; border: 1px solid #d1d5db; background-color: #f9fafb; font-weight: 600; color: #374151; width: 38%;">
                        ${escapeHtml(key)}
                    </td>
                    <td style="padding: 10px 14px; border: 1px solid #d1d5db; color: #111827;">
                        ${displayVal}
                    </td>
                </tr>
            `);
        }
    }

    const detailsTableHtml = detailRows.length > 0
        ? `
            <table style="width: 100%; border-collapse: collapse; margin: 24px 0; font-size: 14px;">
                <tbody>
                    ${detailRows.join("")}
                </tbody>
            </table>
        `
        : "";

    return `
        <!DOCTYPE html>
        <html>
            <head>
                <meta charset="UTF-8" />
                <title>${escapeHtml(document.name)} - ${escapeHtml(documentNumber)}</title>
            </head>
            <body style="font-family: Arial, sans-serif; padding: 40px; color: #111827; line-height: 1.6;">
                <div style="border: 2px solid #1f2937; padding: 32px; border-radius: 6px;">
                    <div style="border-bottom: 2px solid #e5e7eb; padding-bottom: 16px; margin-bottom: 24px;">
                        <h1 style="margin: 0 0 8px 0; font-size: 24px; color: #111827;">
                            ${escapeHtml(document.name)}
                        </h1>
                        <p style="margin: 0; font-size: 14px; color: #4b5563;">
                            Certificate No: <strong>${escapeHtml(documentNumber)}</strong>
                        </p>
                    </div>

                    <p style="font-size: 15px; margin: 0 0 16px 0;">
                        This certifies that <strong>${escapeHtml(student.name)}</strong>
                        (PRN: <strong>${escapeHtml(student.prn)}</strong>${student.departmentId?.name ? `, Department of ${escapeHtml(student.departmentId.name)}` : ""})
                        has been issued this document on <strong>${escapeHtml(formattedDate)}</strong>.
                    </p>

                    ${detailsTableHtml}

                    <p style="font-size: 14px; color: #1f2937; background-color: #f3f4f6; padding: 12px 16px; border-left: 4px solid #111827; margin: 20px 0 32px 0;">
                        The details stated above have been duly verified against official institutional records, are confirmed to be true and correct, and this document is officially issued by the college.
                    </p>

                    <div style="display: flex; justify-content: space-between; align-items: flex-end; margin-top: 36px; padding-top: 20px; border-top: 1px solid #d1d5db;">
                        <div style="text-align: center;">
                            <img src="${qrDataUrl}" alt="Verification QR Code" style="width: 120px; height: 120px; display: block; margin: 0 auto;" />
                            <div style="font-family: monospace; font-size: 11px; font-weight: 600; color: #111827; margin-top: 6px;">
                                ${escapeHtml(verificationId)}
                            </div>
                            <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">
                                Scan QR or enter ID to verify
                            </div>
                        </div>

                        <div style="text-align: right; font-size: 13px; color: #374151;">
                            <div style="height: 50px;"></div>
                            <div style="border-top: 1px solid #374151; padding-top: 6px; min-width: 180px;">
                                <strong>Authorized Signatory</strong><br />
                                <span style="font-size: 12px; color: #6b7280;">College Administration</span>
                            </div>
                        </div>
                    </div>
                </div>
            </body>
        </html>
    `;
};

// Helper: Generate PDF Buffer from HTML string using Puppeteer
const generatePdfBuffer = async (htmlContent) => {
    const browser = await puppeteer.launch({
        headless: "new",
        args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });
    try {
        const page = await browser.newPage();
        await page.setContent(htmlContent, { waitUntil: "networkidle0" });
        const pdfUint8Array = await page.pdf({
            format: "A4",
            printBackground: true,
            margin: {
                top: "15mm",
                right: "15mm",
                bottom: "15mm",
                left: "15mm"
            }
        });
        return Buffer.from(pdfUint8Array);
    } finally {
        await browser.close();
    }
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
            .populate("document");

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
        // 1 & 2. Render HTML template with student/application data + QR code + verificationId
        const populatedHtml = await renderCertificateHtml({
            application,
            student: application.student,
            document: application.document,
            documentNumber,
            verificationId,
            issuedAt: now

        });
        // 3. Generate PDF buffer
        const pdfBuffer = await generatePdfBuffer(populatedHtml);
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
// 3. POST /api/issuance/:issuedDocumentId/generate-otp - Student generates 30-min collection OTP (Student)
export const generateCollectionOtp = async (req, res) => {
    try {
        const { issuedDocumentId } = req.params;
        if (!mongoose.Types.ObjectId.isValid(issuedDocumentId)) {
            return send_error(res, 400, null, "Invalid issued document ID format");
        }
        const studentProfile = await StudentProfile.findOne({ userId: req.user._id }).select("_id");
        if (!studentProfile) {
            return send_error(res, 404, null, "Student profile not found");
        }
        const issuedDoc = await IssuedDocument.findById(issuedDocumentId).populate("application");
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
        console.log(`Generated OTP: ${plainOtp}`)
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
        const rawOtp = typeof req.body?.otp === "string" ? req.body.otp.trim() : String(req.body?.otp || "").trim();
        if (!mongoose.Types.ObjectId.isValid(issuedDocumentId)) {
            return send_error(res, 400, null, "Invalid issued document ID format");
        }
        if (!/^\d{6}$/.test(rawOtp)) {
            return send_error(res, 400, null, "A valid 6-digit OTP is required");
        }
        const issuedDoc = await IssuedDocument.findById(issuedDocumentId).populate("application");
        if (!issuedDoc || !issuedDoc.application) {
            return send_error(res, 404, null, "Issued document not found");
        }
        const isAuthorized = await checkAuthorizedIssuer(req.user, issuedDoc.application);
        if (!isAuthorized) {
            return send_error(res, 403, null, "Forbidden: You are not authorized to verify collection");
        }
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
