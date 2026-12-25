import express from "express";
import { protectedRoute } from "../middlewares/auth.js";
import { isAdmin, isStudent } from "../middlewares/rbac.js";
import {
    createDocument,
    getAllDocuments,
    getDocumentById,
    updateDocument,
    updateDocumentStatus,
    getDocumentFormForStudent
} from "../controllers/document.js";

const router = express.Router();

// Authenticated route (role-filtered inside controller)
router.get("/", protectedRoute, getAllDocuments);

// Student dynamic form route
router.get("/:documentId/form", protectedRoute, isStudent, getDocumentFormForStudent);

// Admin document configuration routes
router.post("/", protectedRoute, isAdmin, createDocument);
router.get("/:documentId", protectedRoute, isAdmin, getDocumentById);
router.put("/:documentId", protectedRoute, isAdmin, updateDocument);
router.patch("/:documentId/status", protectedRoute, isAdmin, updateDocumentStatus);

export default router;