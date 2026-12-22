import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
    {
        email: {
            type: String,
            required: true,
            unique: true,      // Creates a unique index in MongoDB
            lowercase: true,   // Saves "User@Example.com" as "user@example.com"
            trim: true         // Removes accidental spaces
        },

        passwordHash: {
            type: String,
            default: null
        },

        role: {
            type: String,
            enum: ["student", "staff", "admin"],
            required: true
        },

        isActive: {
            type: Boolean,
            default: false
        }
    },
    {
        timestamps: true
    }
);

UserSchema.virtual("studentProfile", {
    ref: "StudentProfile",
    localField: "_id",
    foreignField: "userId",
    justOne: true
});

UserSchema.virtual("staffProfile", {
    ref: "StaffProfile",
    localField: "_id",
    foreignField: "userId",
    justOne: true
});

UserSchema.set("toJSON", { virtuals: true });
UserSchema.set("toObject", { virtuals: true });

const User = mongoose.model("User", UserSchema);

export default User;