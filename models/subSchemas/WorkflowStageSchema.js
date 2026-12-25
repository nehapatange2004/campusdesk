import mongoose from "mongoose";
import constants from "../../config/constants.json" with { type: 'json' };

const designations = constants["designations"]

const workflowStageSchema = new mongoose.Schema({

    // Defines the sequence of approval
    stageNumber: {
        type: Number,
        required: true,
        min: 1
    },

    // Human-readable name of the stage
    stageName: {
        type: String,
        required: true
    },

    // Required system-level role
    // of the approver
    approverRole: {
        type: String,
        enum: ["admin", "staff"],
        required: true
    },

    // Required designation for staff approval
    designation: {
        type: String,
        enum: designations
    },

    // Determines which department's staff
    // can perform this approval
    departmentScope: {
        type: String,
        enum: [
            "studentDepartment",
            "college",
            "specificDepartment"
        ],
        required: true
    },

    // Used only when departmentScope
    // is specificDepartment
    department: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Department"
    },

    // ANY eligible approver can complete
    // this approval stage
    approvalRule: {
        type: String,
        enum: ["ANY"],
        default: "ANY"
    }

}, {
    _id: false
});

export default workflowStageSchema;