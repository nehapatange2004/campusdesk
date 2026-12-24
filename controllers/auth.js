import { printErrorLog } from "../utils/logger.js";
import {
    comparePasswords,
    comparePasswordWithConfirmPassword,
    generateToken,
    hashPassword,
    passwordToken,
} from "../utils/auth.js";
import mongoose from "mongoose";
import User from "../models/User.js";
import StudentProfile from "../models/StudentProfile.js";
import StaffProfile from "../models/StaffProfile.js";
// import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";
import Department from "../models/Department.js";
import { passwordInvite, sendEmail } from "../utils/mail.js";
import { send_data, send_error } from "../utils/send_response.js";
import constants from "../config/constants.json" with { type: 'json' };
dotenv.config();
// cloudinary.config({
//   cloud_name: process.env.CLOUD_NAME,
//   api_secret: process.env.API_SECRET,
//   api_key: process.env.API_KEY,
// });
const isProduction = process.env.isProduction === '1'
const COOKIE_SPEC = {
    httpOnly: true,                 // Prevents frontend JavaScript from accessing the cookie (blocks XSS attacks)
    secure: isProduction, // Enforces HTTPS only in production environments
    sameSite: isProduction? "none": "lax",             // Protects against CSRF attacks
}

// export const addUser = async (email, role, passwordHash) => {
//     try {
//         const user = await User.insertOne({ "email": email, role, passwordHash });
//         return user;
//     } catch (err) {
//         return res.json(err);
//     }
// }
const designations = constants["designations"];
export const signInUser = async (req, res) => {
    try {
        // console.log(req.body.name);
        // console.log(req.body.email);
        // console.log(req.body.password);
        const email = req.body?.email.trim().toLowerCase();
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!(emailRegex.test(email))) return res.status(401).json({ message: "Invalid email" });

        const user = await User.findOne({ "email": email });

        // console.log(user)
        if (!user) {
            return res.status(401).send({ message: "User not found!" });
        }

        if (user.role === "student") {
            await user.populate("studentProfile");
        } else if (user.role === "staff") {
            await user.populate("staffProfile");
        }
        // campare the password
        const isMatch = await comparePasswords(req.body.password, user.passwordHash);
        if (!isMatch) {
            return res.status(401).send({ message: "Invalid Credentials!" });
        }

        const token = generateToken(user._id, user.email);

        // Set the cookie on the response object
        res.cookie("token", token, {
            ...COOKIE_SPEC,
            maxAge: 30 * 24 * 60 * 60 * 1000 // Cookie expiration time in milliseconds (e.g., 30 days)
        });


        const signInUserResponse = user.toJSON();
        delete signInUserResponse.passwordHash; // remove the passwordHash from payload being sent
        signInUserResponse.token = token;

        return send_data(res, 200, signInUserResponse, "Signin Sucessful")
    } catch (err) {
        console.log("Error while getting data from mongo: ", err);
        printErrorLog("Auth Controller ", "SigninUser", err)
        return send_error(res, 500, err, "Internal Server Error")
    }
};

export const signUpNewStudent = async (req, res) => {
    try {
        const {
            email,
            password,
            name,
            phone,
            departmentId,
            prn,
            currentYear,
            admissionYear,
            passoutYear
        } = req.body || {};

        // 1. Required field validation
        if (
            !email || !password || !name ||
            !departmentId || !prn ||
            currentYear === undefined ||
            admissionYear === undefined ||
            passoutYear === undefined
        ) {
            return send_error(
                res, 400, "Missing fields",
                "Please provide all required student details."
            );
        }

        // 2. Normalize inputs
        if (
            typeof email !== "string" ||
            typeof password !== "string" ||
            typeof name !== "string" ||
            typeof departmentId !== "string" ||
            typeof prn !== "string"
        ) {
            return send_error(res, 400, "Invalid input", "Invalid field types.");
        }

        const cleanEmail = email.trim().toLowerCase();
        const cleanName = name.trim();
        const cleanPRN = prn.trim().toUpperCase();
        const cleanPhone = typeof phone === "string" ? phone.trim() : "";

        // 3. Email validation
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

        if (!emailRegex.test(cleanEmail)) {
            return send_error(res, 400, "Invalid email", "Enter a valid email address.");
        }

        // 4. Name validation
        if (!cleanName) {
            return send_error(res, 400, "Invalid name", "Student name cannot be empty.");
        }

        // 5. Phone validation (optional)
        if (phone !== undefined && phone !== null) {
            if (
                typeof phone !== "string" ||
                !/^[6-9]\d{9}$/.test(cleanPhone)
            ) {
                return send_error(res, 400, "Invalid phone", "Enter a valid 10-digit Indian mobile number.");
            }
        }

        // 6. PRN validation
        const sppuPrnRegex = /^\d{8}[A-Z]$/;

        if (!sppuPrnRegex.test(cleanPRN)) {
            return send_error(
                res, 400, "Invalid PRN",
                "Enter a valid PRN format (e.g. 12345678H)."
            );
        }

        // 7. Department ID syntax validation
        if (!mongoose.isValidObjectId(departmentId)) {
            return send_error(res, 400, "Invalid department ID", "Select a valid department.");
        }

        // 8. Academic validation
        if (
            !Number.isInteger(currentYear) ||
            currentYear < 1 ||
            currentYear > 6
        ) {
            return send_error(res, 400, "Invalid current year", "Current year must be between 1 and 6.");
        }

        if (
            !Number.isInteger(admissionYear) ||
            admissionYear < 2000
        ) {
            return send_error(res, 400, "Invalid admission year", "Enter a valid admission year.");
        }

        if (
            !Number.isInteger(passoutYear) ||
            passoutYear <= admissionYear
        ) {
            return send_error(res, 400, "Invalid passout year", "Passout year must be greater than admission year.");
        }

        // 9. Check duplicate email
        const existingUser = await User.findOne({ email: cleanEmail });

        if (existingUser) {
            return send_error(res, 409, "Duplicate email", "An account with this email already exists.");
        }

        // 10. Check duplicate PRN
        const existingProfile = await StudentProfile.findOne({ prn: cleanPRN });

        if (existingProfile) {
            return send_error(res, 409, "Duplicate PRN", "An account with this PRN is already registered.");
        }

        // 11. Check department exists and is active
        const department = await Department.findOne({
            _id: departmentId,
            isActive: true
        });

        if (!department) {
            return send_error(res, 400, "Invalid department", "Selected department does not exist or is inactive.");
        }

        // 12. Hash password using your existing utility
        const hashedPassword = await hashPassword(password);

        // 13. Create User (student remains inactive until Admin activates)
        const newUser = new User({
            email: cleanEmail,
            passwordHash: hashedPassword,
            role: "student",
            isActive: false
        });

        await newUser.save();

        // 14. Create StudentProfile
        const newUserProfile = new StudentProfile({
            userId: newUser._id,
            name: cleanName,
            phone: cleanPhone || undefined,
            departmentId: department._id,
            prn: cleanPRN,
            currentYear,
            admissionYear,
            passoutYear
        });

        await newUserProfile.save();

        // 15. Generate token using your existing utility
        const token = generateToken(newUser._id, newUser.email);

        res.cookie("token", token, {
            ...COOKIE_SPEC,
            maxAge: 30 * 24 * 60 * 60 * 1000
        });

        // 16. Send response
        return send_data(
            res,
            201,
            {
                ...newUser.toJSON(),
                profile: newUserProfile.toJSON()
            },
            "Student registered successfully. Account pending Admin activation."
        );

    } catch (err) {
        printErrorLog("Auth Controller", "signUpNewStudent", err);

        if (err.code === 11000) {
            return send_error(
                res, 409, "Duplicate record",
                "Email or PRN is already registered."
            );
        }

        return send_error(
            res, 500, err,
            "Internal server error during student registration."
        );
    }
};

export const signOutUser = async (req, res) => {
    res.clearCookie("token", COOKIE_SPEC);

    return res.status(200).json({ message: "Logged out successfully" });
}

export const createStaffAndSendInvite = async (req, res) => {
    try {
        const { email, name, phone, designation, departmentId } = req.body;

        // console.log(req.body);

        // 1. Validate required fields
        if (
            typeof email !== "string" || !email.trim() ||
            typeof name !== "string" || !name.trim() ||
            typeof phone !== "string" || !phone.trim() ||
            typeof designation !== "string" || !designation.trim() ||
            typeof departmentId !== "string" || !departmentId.trim()
        ) {
            return send_error(
                res,
                400,
                "Missing or invalid required fields.",
                "Email, name, phone number, designation, and departmentId are required."
            );
        }

        const normalizedEmail = email.trim().toLowerCase();
        const normalizedName = name.trim();
        const normalizedPhone = phone.trim();
        const normalizedDesignation = designation.trim().toUpperCase();

        // 2. Validate email format
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

        if (!emailRegex.test(normalizedEmail)) {
            return send_error(res, 400, "Invalid email format.", "Fail");
        }

        // 3. Check if user already exists
        const existingUser = await User.findOne({ email: normalizedEmail });

        if (existingUser) {
            return send_error(
                res,
                409,
                "A user with this email already exists.",
                "Fail"
            );
        }

        // 4. Verify department exists and is active
        const department = await Department.findOne({
            _id: departmentId,
            isActive: true
        });

        if (!department) {
            return send_error(
                res,
                404,
                "Selected department does not exist or is inactive.",
                "Fail"
            );
        }

        // 5. Verify correct designation
        if (!designations.includes(normalizedDesignation)) {
            return send_error(
                res,
                400,
                `${designation} is not a valid designation.`,
                "Fail"
            );
        }

        // 6. Create base User record
        const newUser = await User.create({
            email: normalizedEmail,
            role: "staff"
        });

        // console.log(`User created: ${newUser._id}`);

        // 7. Create linked StaffProfile record
        let staffProfile;

        try {
            staffProfile = await StaffProfile.create({
                userId: newUser._id,
                name: normalizedName,
                phone: normalizedPhone,
                departmentId: department._id,
                designation: normalizedDesignation
            });
        } catch (err) {
            // Roll back User creation if StaffProfile creation fails
            await User.findByIdAndDelete(newUser._id);
            throw err;
        }

        // 8. Generate invite token
        const inviteToken = passwordToken(
            newUser._id,
            newUser.email,
            "staff-invite"
        );

        // 9. Build frontend link
        const clientUrl = process.env.CLIENT || "http://localhost:5173";

        const inviteLink = `${clientUrl}/signup/staff/create-password?token=${encodeURIComponent(inviteToken)}`;

        // 10. Send invite email
        await sendEmail({
            to: newUser.email,
            subject: "CampusDesk: Set Password",
            text: "",
            html: passwordInvite({
                name: staffProfile.name,
                text: "Please click below to set your password for your account.",
                inviteLink
            })
        });

        return send_data(
            res,
            201,
            {
                userId: newUser._id,
                email: newUser.email
            },
            "Staff created and password setup email sent."
        );

    } catch (err) {
        console.error("Error in createStaffAndSendInvite:", err);

        return send_error(
            res,
            500,
            err.message,
            "Failed to create staff or send invite email."
        );
    }
};

export const setPasswordForNewStaffViaInviteLink = async (req, res) => {
    try {

        // Validate password & confirmPassword
        const { password, confirmPassword } = req.body;
        if (!comparePasswordWithConfirmPassword(password, confirmPassword)) {
            return send_error(res, 404, "Fail", "password and confirmPassword are required and must match");
        }

        const decoded = req.decodedToken;
        // Find the invited user by ID or email from token payload
        const user = await User.findById(decoded.userId || decoded.id);
        if (!user) {
            return send_error(res, 404, "Fail", "Invited user account not found");
        }

        // Prevent reusing the link if password already set
        if (user.passwordHash) {
            return send_error(res, 400, "Fail", "Account is already activated. Please log in.");
        }

        // Hash and save the new password
        user.passwordHash = await hashPassword(password);
        user.isActive = true;
        await user.save();

        return send_data(
            res,
            200,
            {
                userId: user._id,
                email: user.email,
            },
            "Password set successfully! You can now log in."
        );
    } catch (err) {
        printErrorLog("Auth controller", "setPasswordForStaffViaInviteLink", err)
        return send_error(res, 500, "Fail", "Internal Server Error");
    }
}

export const resetPassword = async (req, res) => {
    try {
        // Validate password & confirmPassword
        const { password, confirmPassword } = req.body;
        if (!comparePasswordWithConfirmPassword(password, confirmPassword)) {
            return send_error(res, 404, "Fail", "password and confirmPassword are required and must match");
        }
        const decoded = req.decodedToken;
        // Find the invited user by ID or email from token payload
        const user = await User.findById(decoded.userId || decoded.id);
        if (!user) {
            return send_error(res, 404, "Fail", "Invited user account not found");
        }

        // Hash and save the new password
        user.passwordHash = await hashPassword(password);
        await user.save();

        return send_data(
            res,
            200,
            {
                userId: user._id,
                email: user.email,
            },
            "Password set successfully! You can now log in."
        );

    } catch (err) {
        printErrorLog("Auth Controller", "resetPassword", err);
        return send_error(res, 500, "Fail", "Internal Server Error");
    }
}

export const requestResetPasswordLink = async (req, res) => {
    try {
        if (!req.body || !req.body.email) {
            return send_error(res, 400, "Email required", "Invalid Email")
        }
        const email = req.body?.email.trim().toLowerCase();
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!(emailRegex.test(email))) return res.status(401).json({ message: "Invalid email" });

        const user = await User.findOne({ email: email });

        if (user.role === "student") {
            await user.populate("studentProfile");
        } else if (user.role === "staff") {
            await user.populate("staffProfile");
        }

        if (!user) return send_error(res, 404, "NOT FOUND", "User not found");

        const inviteToken = passwordToken(user._id, user.email, "reset-password");

        const clientUrl = process.env.CLIENT || "http://localhost:5173";

        const inviteLink = `${clientUrl}/reset-password?token=${encodeURIComponent(inviteToken)}`;

        // 10. Send invite email
        await sendEmail({
            to: user.email,
            subject: "CampusDesk: Reset Password",
            text: "",
            html: passwordInvite({
                name: "",
                text: "Please click below to set your password for your account.",
                inviteLink
            })
        });


        return send_data(
            res,
            201,
            {
                email: user.email
            },
            "If account with this email exits, it will receive the reset link in a while."
        );
    } catch (err) {
        printErrorLog("Auth Controller", "requestResetPasswordLink", err);
        return send_error(res, 500, "Fail", "Internal Server Error");
    }
}
// export const updateProfilePic = async (req, res) => {
//     try {
//         const user = await User.findOne({ email: req.user?.email });
//         if (req.body?.profilepic) {
//             console.log("Towards updating the profile pic for\n", req.user);
//             await User.updateOne(
//                 { _id: req.user._id },
//                 {
//                     $set: { profilepic: req.body.profilepic },
//                 }
//             );
//             // console.log("profile set in the db done!");
//             const updatedUser = await User.findOne({ email: req.user?.email });
//             console.log("Profile Pic: ", req.body.profilepic);

//             // console.log("Upadated USERDETAILS: ", updatedUser);
//             return res.send(updatedUser);
//         }
//         // console.log("Body of updateprofile: ", req.body)
//         if (!req.body.base64) return res.send({ "message": "No profile pic selected!" });


//         //when teh user have his/her own img from storage
//         const filePath = req.body.base64;

//         const result = await cloudinary.uploader.upload(filePath, {
//             public_id: `${req.user._id}`,
//             overwrite: true,
//             folder: "samples/test1",
//         });
//         // const data = await result.json();
//         // console.log("dAta: ", result);
//         // console.log("Req body: ", filePath);
//         // cloudinary

//         await User.updateOne(
//             { _id: user._id },
//             {
//                 $set: { profilepic: result.secure_url },
//             }
//         );
//         const updatedUser = await User.findOne({ email: req.user?.email });
//         // fs.unlinkSync(filePath);
//         return res.send(updatedUser);

//     } catch (err) {
//         return res.status(304).send(err);
//     }
// };


