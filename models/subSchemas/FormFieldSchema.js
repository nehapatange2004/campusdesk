import mongoose from "mongoose";

const formFieldSchema = new mongoose.Schema({

    // Unique identifier of the field
    // within this document's form
    fieldKey: {
        type: String,
        required: true
    },

    // Human-readable label displayed on the form
    label: {
        type: String,
        required: true
    },

    // Reference to the reusable field definition
    fieldType: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "FieldType",
        required: true
    },

    // Determines whether the student
    // must provide a value
    required: {
        type: Boolean,
        default: true
    },

    // Available choices for dropdown fields
    options: {
        type: [String],
        default: []
    },

    // Determines where the value comes from
    source: {
        type: String,
        enum: ["manual", "studentProfile"],
        default: "manual"
    },

    // Identifies the profile information
    // to be automatically fetched
    sourceKey: {
        type: String
    }

}, {
    _id: false
});

export default formFieldSchema;