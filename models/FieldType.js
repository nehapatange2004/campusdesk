import mongoose from "mongoose";

const fieldTypeSchema = new mongoose.Schema({

    // Display name of the field type
    name: {
        type: String,
        required: true,
        unique: true
    },

    // Determines which input component
    // should be rendered on the frontend
    inputType: {
        type: String,
        enum: [
            "text",
            "number",
            "date",
            "email",
            "textarea",
            "select",
            "checkbox",
            "file"
        ],
        required: true
    },

    // Optional validation rules for the field
    validation: {

        // Minimum and maximum numeric values
        min: Number,
        max: Number,

        // Minimum and maximum character limits
        minLength: Number,
        maxLength: Number,

        // Regular expression pattern, if required
        pattern: String
    },

    // Determines whether this field type
    // can be used in new document configurations
    isActive: {
        type: Boolean,
        default: true
    }

}, {
    timestamps: true
});

export default mongoose.model(
    "FieldType",
    fieldTypeSchema
);