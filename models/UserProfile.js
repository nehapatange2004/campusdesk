import mongoose from "mongoose";

const UserProfileSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    name: {
        type: String, required: true, trim: true,

    },

    phone: { type: Number, required: true },
    department: {
        type: String,
        enum: [
            "computer",
            "information_technology",
            "electronics_telecommunication",
            "mechanical",
            "civil",
            "electrical",
            "basic_sciences",
            "administration",
            "accounts_finance",
            "examination_cell",
            "library",
            "registrar",
            "human_resources",
            "it_support",
            "admin",
            ""
        ],

    },

    // Student Sub-Object (Only populated if role === "student")
    studentDetail: {

        prn: { type: String, uppercase: true, trim: true, sparse: true, unique: true },
        currentYear: {
            type: Number,
            enum: [1, 2, 3, 4, 5, 6],
            trim: true
        },
        // academicYear: {
        //     from: {
        //         type: String,
        //         trim: true
        //     },
        //     "to": {
        //         type: String,
        //         trim: true
        //     },
        // },
        admissionYear: {
            type: Number,
            min: 2000,
        },
        passoutYear: {
            type: Number,
            

        },
    },

    // Staff Sub-Object (Only populated if role === "staff")
    staffDetail: {
        staffId: { type: String, uppercase: true, trim: true, sparse: true, unique: true },
        position: {
            type: String,
            enum: ["teacher", "hod", "clerk", "exam_officer", "accounts_officer", "librarian", "principal", "vice_principal", "director", "administrative_officer", "admin", "other"]
        }
    }
}, { timestamps: true });

export default mongoose.model("UserProfile", UserProfileSchema);
