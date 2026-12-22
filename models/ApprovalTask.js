import mongoose from "mongoose";

const approvalTaskSchema = new mongoose.Schema({

    // Application for which this
    // approval task has been generated
    application: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Application",
        required: true
    },

    // Position of this task in the workflow
    stageNumber: {
        type: Number,
        required: true
    },

    // Name of the approval stage
    stageName: {
        type: String,
        required: true
    },

    // Required system-level role
    approverRole: {
        type: String,
        enum: ["admin", "staff"],
        required: true
    },

    // Required staff designation
    designation: {
        type: String
    },

    // Resolved department for this task
    // Null for college-level approval
    department: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Department"
    },

    // Any eligible approver can
    // complete this task
    approvalRule: {
        type: String,
        enum: ["ANY"],
        default: "ANY"
    },

    // Current state of the approval task
    status: {
        type: String,
        enum: [
            "WAITING",
            "PENDING",
            "APPROVED",
            "REJECTED",
            "CANCELLED"
        ],
        default: "WAITING"
    },

    // Actual user who approved or rejected
    // this task
    actedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    },

    // Time at which the decision was made
    actedAt: {
        type: Date
    },

    // Additional comments from the approver
    remarks: {
        type: String
    }

}, {
    timestamps: true
});

// Prevents duplicate tasks for the same
// application and approval stage
approvalTaskSchema.index(
    {
        application: 1,
        stageNumber: 1
    },
    {
        unique: true
    }
);

export default mongoose.model(
    "ApprovalTask",
    approvalTaskSchema
);