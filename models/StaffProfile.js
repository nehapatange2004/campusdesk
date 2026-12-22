import mongoose from "mongoose";
import designations from "../constants/designations.js";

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
            enum: [
                "PRINCIPAL",
                "VICE_PRINCIPAL",
                "HEAD_OF_DEPARTMENT",
                "DEPUTY_HOD",
                "DEAN",
                "REGISTRAR",
                "DEPUTY_REGISTRAR",
                "ASSISTANT_REGISTRAR",
                "ADMINISTRATIVE_OFFICER",
                "OFFICE_SUPERINTENDENT",
                "SENIOR_CLERK",
                "JUNIOR_CLERK",
                "STUDENT_SECTION_OFFICER",
                "EXAMINATION_OFFICER",
                "CONTROLLER_OF_EXAMINATIONS",
                "ASSISTANT_CONTROLLER_OF_EXAMINATIONS",
                "EXAMINATION_CELL_COORDINATOR",
                "ACCOUNTS_OFFICER",
                "SCHOLARSHIP_OFFICER",
                "ASSISTANT_PROFESSOR",
                "ASSOCIATE_PROFESSOR",
                "PROFESSOR"
            ],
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