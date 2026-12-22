import mongoose from "mongoose";

const StudentProfileSchema = new mongoose.Schema(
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
            trim: true
        },

        prn: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true
        },

        departmentId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Department",
            required: true
        },

        currentYear: {
            type: Number,
            enum: [1, 2, 3, 4, 5, 6],
            required: true
        },

        admissionYear: {
            type: Number,
            required: true,
            min: 2000
        },

        passoutYear: {
            type: Number,
            required: true
        }
    },
    {
        timestamps: true
    }
);

export default mongoose.model(
    "StudentProfile",
    StudentProfileSchema
);