import express from "express";
import { isAdmin } from "../middlewares/rbac.js";
import { protectedRoute } from "../middlewares/auth.js";
import {
    getAllFieldTypes,
    getFieldTypeById
} from "../controllers/fieldtype.js"

const router = express.Router();

router.get("/", protectedRoute, isAdmin, getAllFieldTypes);
router.get("/:fieldTypeId", protectedRoute, isAdmin, getFieldTypeById);

export default router;
