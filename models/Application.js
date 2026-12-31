import mongoose from "mongoose";

import workflowStageSchema
    from "./subSchemas/WorkflowStageSchema.js";

const applicationSchema = new mongoose.Schema({

    // Unique tracking number generated
    // for every submitted application
    // applicationNumber: {
    //     type: String,
    //     required: true,
    //     unique: true
    // },

    // Reference to the student who
    // submitted the application
    student: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "StudentProfile",
        required: true
    },

    // Reference to the document configuration
    // selected by the student
    document: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Document",
        required: true
    },

    //Mode of delivery
    deliveryMode: {
        type: String,
        enum: ["SOFT_COPY", "HARD_COPY"],
        required: true
    },

    // Stores the actual submitted form values
    // Different documents can have
    // different sets of fields
    formData: {
        type: Map,
        of: mongoose.Schema.Types.Mixed,
        required: true
    },

    // Copy of the approval workflow
    // at the time of submission
    workflowSnapshot: {
        type: [workflowStageSchema],
        required: true
    },

    // Current approval stage number
    currentStage: {
        type: Number,
        default: 1
    },

    // Overall application status
    status: {
        type: String,
        enum: [
            "PENDING",
            "IN_REVIEW",
            "APPROVED",
            "REJECTED",
            "ISSUED",
            "AWAITING_COLLECTION",
            "COLLECTED",
            "CANCELLED"
        ],
        default: "PENDING"
    },

    // Reason provided if the application
    // is rejected at any stage
    rejectionReason: {
        type: String
    },

    // Date and time of submission
    submittedAt: {
        type: Date,
        default: Date.now
    },

    // Date and time when the application
    // reaches a terminal state
    completedAt: {
        type: Date
    },
    issuedDocument: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "IssuedDocument",
        default: null
    }

}, {
    timestamps: true
});

// Virtual populate linking Application._id -> ApprovalTask.application
applicationSchema.virtual("tasks", {
    ref: "ApprovalTask",
    localField: "_id",
    foreignField: "application",
    options: { sort: { stageNumber: 1 } }
});

applicationSchema.set("toJSON", { virtuals: true });
applicationSchema.set("toObject", { virtuals: true });


export default mongoose.model(
    "Application",
    applicationSchema
);