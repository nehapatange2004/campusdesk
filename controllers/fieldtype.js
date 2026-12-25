import mongoose from "mongoose";
import FieldType from "../models/FieldType.js";
import { send_data, send_error } from "../utils/send_response.js";

// GET /api/field-types - Get available field types (Admin)
// Supports optional query filters: ?isActive=true&inputType=text
export const getAllFieldTypes = async (req, res) => {
    try {
        const { isActive, inputType } = req.query;
        const filter = {};

        if (isActive === "true" || isActive === "false") {
            filter.isActive = isActive === "true";
        }

        if (typeof inputType === "string" && inputType.trim()) {
            filter.inputType = inputType.trim().toLowerCase();
        }

        const fieldTypes = await FieldType.find(filter).sort({ createdAt: 1 });

        return send_data(
            res,
            200,
            { fieldTypes },
            "Field types fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

// GET /api/field-types/:fieldTypeId - Get single field type details (Admin)
export const getFieldTypeById = async (req, res) => {
    try {
        const { fieldTypeId } = req.params;

        if (!mongoose.Types.ObjectId.isValid(fieldTypeId)) {
            return send_error(res, 400, null, "Invalid fieldType ID format");
        }

        const fieldType = await FieldType.findById(fieldTypeId);

        if (!fieldType) {
            return send_error(res, 404, null, "Field type not found");
        }

        return send_data(
            res,
            200,
            { fieldType },
            "Field type details fetched successfully"
        );
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};
