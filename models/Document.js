import mongoose from "mongoose";

import formFieldSchema
    from "./subSchemas/FormFieldSchema.js";

import workflowStageSchema
    from "./subSchemas/WorkflowStageSchema.js";

const documentSchema = new mongoose.Schema({

    // Name of the document available
    // for students to apply
    name: {
        type: String,
        required: true,
        unique: true
    },

    // Unique short code for the document
    code: {
        type: String,
        required: true,
        unique: true,
        uppercase: true
    },

    // Description of the document
    description: {
        type: String
    },

    // Dynamic application form fields
    // Embedded FormField sub-documents
    formFields: {
        type: [formFieldSchema],
        default: []
    },

    // Sequential approval configuration
    // Embedded WorkflowStage sub-documents
    approvalWorkflow: {
        type: [workflowStageSchema],
        default: []
    },

    // Determines whether students can
    // currently apply for this document
    isActive: {
        type: Boolean,
        default: true
    },

    // Prevents configuration changes
    // after applications have been submitted
    isLocked: {
        type: Boolean,
        default: false
    },
    deliveryMode: {
        type: String,
        enum: ["SOFT_COPY", "HARD_COPY"],
        // required: true
    },
    htmlTemplate: {
        type: String,
    }
}, {
    timestamps: true
});

export default mongoose.model(
    "Document",
    documentSchema
);