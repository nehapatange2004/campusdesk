import express from "express";
import { protectedRoute } from "../middlewares/auth.js";
import { isStudent } from "../middlewares/rbac.js";
import { send_error } from "../utils/send_response.js";
import {
    issueSoftCopy,
    issueHardCopy,
    generateCollectionOtp,
    verifyCollectionOtp,
    getMyIssuedDocuments,
    getIssuedDocumentById,
    downloadIssuedDocument,
    verifyIssuedDocumentPublic
} from "../controllers/issuance.js";

const router = express.Router();

const isAdminOrStaff = (req, res, next) => {
    if (!req.user || !["admin", "staff"].includes(req.user.role)) {
        return send_error(res, 403, null, "Forbidden: Only admin or staff can access");
    }
    next();
};

// Public QR / Document ID verification route (No login required so anyone scanning QR can verify)
router.get("/issued/verify/:documentId", verifyIssuedDocumentPublic);

// Student routes (keep /my before /:issuedDocumentId)
router.get("/my", protectedRoute, isStudent, getMyIssuedDocuments);
router.post("/:issuedDocumentId/generate-otp", protectedRoute, isStudent, generateCollectionOtp);

// Authorized issuer routes (Admin / Staff)
router.post("/applications/:applicationId/soft-copy", protectedRoute, isAdminOrStaff, issueSoftCopy);
router.post("/applications/:applicationId/hard-copy", protectedRoute, isAdminOrStaff, issueHardCopy);
router.post("/:issuedDocumentId/verify-otp", protectedRoute, isAdminOrStaff, verifyCollectionOtp);

// Authorized user routes (Admin, Staff, or owner Student)
router.get("/:issuedDocumentId", protectedRoute, getIssuedDocumentById);
router.get("/:issuedDocumentId/download", protectedRoute, downloadIssuedDocument);

export default router;