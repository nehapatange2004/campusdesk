import mongoose from "mongoose";
import constants from "../config/constants.json" with { type: 'json' };

const StaffProfileSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true
        },

        name: {
            type: String,
            required: true,
            trim: true
        },

        phone: {
            type: String,
            required: true,
            trim: true
        },

        departmentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Department",
            required: true
        },

        designation: {
            type: String,
            enum: constants["designations"],
            required: true
        }
    },
    {
        timestamps: true
    }
);

StaffProfileSchema.index({
    departmentId: 1,
    designation: 1
});

export default mongoose.model(
    "StaffProfile",
    StaffProfileSchema
);