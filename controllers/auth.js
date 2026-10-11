import { printErrorLog } from "../utils/error.js";
import {
    comparePasswords,
    generateToken,
    hashPassword,
} from "../utils/auth.js";
import User from "../models/User.js";
import UserProfile from "../models/UserProfile.js";
// import { v2 as cloudinary } from "cloudinary";
import dotenv from "dotenv";
dotenv.config();
// cloudinary.config({
//   cloud_name: process.env.CLOUD_NAME,
//   api_secret: process.env.API_SECRET,
//   api_key: process.env.API_KEY,
// });
const COOKIE_SPEC = {
    httpOnly: true,                 // Prevents frontend JavaScript from accessing the cookie (blocks XSS attacks)
    secure: process.env.NODE_ENV === "PROD", // Enforces HTTPS only in production environments
    sameSite: "strict",             // Protects against CSRF attacks
}

export const signInUser = async (req, res) => {
    try {
        // console.log(req.body.name);
        // console.log(req.body.email);
        // console.log(req.body.password);
        const email = req.body?.email;
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!(emailRegex.test(email))) return res.status(401).json({ message: "Invalid email" });

        const user = await User.findOne({ email: email }).populate("profile");

        if (!user) {
            return res.status(401).send({ message: "User not found!" });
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
        delete signInUserResponse.passwordHash;
        signInUserResponse.token = token;


        return res.status(200).json(signInUserResponse);
    } catch (err) {
        console.log("Error while getting data from mongo: ", err);
        res.status(500).send({ message: "Internal server error" });
    }
};


export const signUpNewStaff = async (req, res) => {
    try {

        const { email, password, role, name, phone, position, department, staffId } = req.body;

        if (!email || !password || !role || !name || !phone || !staffId) {
            return res.status(400).json({ message: "Email, password, role, name, phone number and staffId are required." });
        }

        const normalizedRole = role.trim().toLowerCase();

        // Validate Profile Information for Non-Admins
        if (normalizedRole !== "admin") {
            if (!department || !position) {
                return res.status(400).json({ message: "First name, last name, phone, department, position, and staffId are required." });
            }
        }


        // Email & Password Regex Validations
        const cleanEmail = email.trim().toLowerCase();
        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
        if (!emailRegex.test(cleanEmail)) {
            return res.status(400).json({ message: "Invalid email format" });
        }

        const passwordRegex = /^(?=.*[a-zA-Z])(?=.*\d)(?=.*[^a-zA-Z0-9]).{4,}$/;
        if (!passwordRegex.test(password.trim())) {
            return res.status(400).json({ message: "Password must have at least one letter, one number, and one special character with NO spaces" });
        }

        // Check for duplicates
        const existingUser = await User.findOne({ email: cleanEmail });
        if (existingUser) {
            return res.status(403).json({ message: "An account with this email already exists!" });
        }

        // if (staffId) {
        const cleanStaffId = staffId.trim().toUpperCase();
        const existingProfileByStaffId = await UserProfile.findOne({ "staffDetail.staffId": cleanStaffId });
        if (existingProfileByStaffId) {
            return res.status(403).json({ message: "A staff account with this Staff ID is already registered!" });
        }
        // }

        // Save User
        const hashedPassword = await hashPassword(password);
        const newUser = new User({
            email: cleanEmail,
            passwordHash: hashedPassword,
            role: normalizedRole
        });
        await newUser.save();

        // Construct profile with separate first and last names
        const staffDetail = {
            position: normalizedRole !== "admin" ? position.trim().toLowerCase() : "admin",
            staffId: staffId.trim().toUpperCase()
        }
        const profileData = {
            userId: newUser._id,
            name: name.trim(),
            phone: phone ? parseInt(phone) : 0,
            department: (normalizedRole !== "admin" && !(["principal", "vice_principal"].includes(position.trim().toLowerCase()))) ? department.trim().toLowerCase() : "",
            staffDetail
        };

        const newUserProfile = new UserProfile(profileData);
        await newUserProfile.save();

        const token = generateToken(newUser._id, newUser.email);
        res.cookie("token", token, {
            ...COOKIE_SPEC,
            maxAge: 30 * 24 * 60 * 60 * 1000
        });

        return res.status(201).json({
            ...newUser.toJSON(),
            profile: newUserProfile.toJSON()
        });

    } catch (err) {
        printErrorLog("auth controller", "signUpNewStaff", err);
        return res.status(500).json({ message: "Internal Server Error", error: err.message });
    }
};

export const signUpNewStudent = async (req, res) => {
    try {
        const { email, password, role, name, phone, department, prn, currentYear, admissionYear, passoutYear } = req.body;

        // Validation checks
        if (!email || !password || !role || !name || !phone || !department || !prn || !currentYear || !([1, 2, 3, 4, 5, 6].includes(currentYear)) || !admissionYear || !passoutYear) {
            return res.status(400).json({ message: "All fields are required with valid details." });
        }


        const cleanEmail = email.trim().toLowerCase();
        const cleanPrn = prn.trim().toUpperCase();

        // SPPU PRN format verification validation (e.g. 12345678H)
        const sppuPrnRegex = /^\d{8}[A-Za-z]$/;
        if (!sppuPrnRegex.test(cleanPrn)) {
            return res.status(400).json({ message: "Enter a valid PRN format (e.g., 12345678H)" });
        }
        if ((parseInt(passoutYear) - parseInt(admissionYear)) <= 0) {
            return res.status(400).json({ message: "Passout year needs to be greater than admissionYesr " });
        }

        // Check for duplicates
        const existingUser = await User.findOne({ email: cleanEmail });
        if (existingUser) {
            return res.status(403).json({ message: "An account with this email already exists!" });
        }

        const existingProfileByPrn = await UserProfile.findOne({ "studentDetail.prn": cleanPrn });
        if (existingProfileByPrn) {
            return res.status(403).json({ message: "An account with this PRN is already registered!" });
        }

        // Save User
        const hashedPassword = await hashPassword(password);
        const newUser = new User({
            email: cleanEmail,
            passwordHash: hashedPassword,
            role: "student"
        });
        await newUser.save();

        // Save Profile with sub-document student details
        const newUserProfile = new UserProfile({
            userId: newUser._id,
            name: name.trim(),
            phone: parseInt(phone),
            department: department.trim().toLowerCase(),
            studentDetail: {
                prn: cleanPrn,
                currentYear, // 1 2 3 4 5 6
                admissionYear: parseInt(admissionYear),
                passoutYear: parseInt(passoutYear)
            }
        });
        await newUserProfile.save();

        const token = generateToken(newUser._id, newUser.email);
        res.cookie("token", token, {
            ...COOKIE_SPEC,
            maxAge: 30 * 24 * 60 * 60 * 1000
        });

        return res.status(201).json({
            ...newUser.toJSON(),
            profile: newUserProfile.toJSON()
        });

    } catch (err) {
        printErrorLog("Auth controller", "signUpNewStudent", err);
        return res.status(500).json({ message: "Internal Server Error", error: err.message });
    }
};

export const signOutUser = async (req, res) => {
    res.clearCookie("token", COOKIE_SPEC);

    return res.status(200).json({ message: "Logged out successfully" });
}

export const updateProfilePic = async (req, res) => {
    try {
        const user = await User.findOne({ email: req.user?.email });
        if (req.body?.profilepic) {
            console.log("Towards updating the profile pic for\n", req.user);
            await User.updateOne(
                { _id: req.user._id },
                {
                    $set: { profilepic: req.body.profilepic },
                }
            );
            // console.log("profile set in the db done!");
            const updatedUser = await User.findOne({ email: req.user?.email });
            console.log("Profile Pic: ", req.body.profilepic);

            // console.log("Upadated USERDETAILS: ", updatedUser);
            return res.send(updatedUser);
        }
        // console.log("Body of updateprofile: ", req.body)
        if (!req.body.base64) return res.send({ "message": "No profile pic selected!" });


        //when teh user have his/her own img from storage
        const filePath = req.body.base64;

        const result = await cloudinary.uploader.upload(filePath, {
            public_id: `${req.user._id}`,
            overwrite: true,
            folder: "samples/test1",
        });
        // const data = await result.json();
        // console.log("dAta: ", result);
        // console.log("Req body: ", filePath);
        // cloudinary

        await User.updateOne(
            { _id: user._id },
            {
                $set: { profilepic: result.secure_url },
            }
        );
        const updatedUser = await User.findOne({ email: req.user?.email });
        // fs.unlinkSync(filePath);
        return res.send(updatedUser);

    } catch (err) {
        return res.status(304).send(err);
    }
};
