import mongoose from "mongoose";

const approvalLogSchema = new mongoose.Schema({

    // Application on which the action
    // was performed
    application: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Application",
        required: true
    },

    // Reference to the specific
    // approval task
    approvalTask: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ApprovalTask",
        required: true
    },

    // User who performed the action
    performedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },

    // Approval stage at which
    // the action was performed
    stageNumber: {
        type: Number,
        required: true
    },

    // Decision taken by the approver
    action: {
        type: String,
        enum: ["APPROVED", "REJECTED"],
        required: true
    },

    // Comments or rejection reason
    remarks: {
        type: String
    },

    // Exact time of the action
    actionAt: {
        type: Date,
        default: Date.now
    }

}, {
    timestamps: true
});

// One final decision per approval task
approvalLogSchema.index(
    { approvalTask: 1 },
    { unique: true }
);

export default mongoose.model(
    "ApprovalLog",
    approvalLogSchema
);