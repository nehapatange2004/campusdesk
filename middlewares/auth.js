import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import User from "../models/User.js";
import { send_data, send_error } from "../utils/send_response.js";
import { hashPassword } from "../utils/auth.js";

dotenv.config();
const JWT_SECRET_KEY = process.env.JWT_SECRET_KEY;
dotenv.config();

export const protectedRoute = async (req, res, next) => {
  try {

    const token = req.cookies?.token;
    // console.log("Request URL:", req.originalUrl);
    // console.log("Cookie header:", req.headers.cookies);
    // console.log("Parsed cookies:", req.cookies);

    console.log("Token received:", Boolean(token));

    if (!token) {
      console.log("No authentication token found!");
      return res.status(401).send({ messsage: "Authentication token not found!" });
    }
    const decoded = jwt.verify(token, JWT_SECRET_KEY);
    // console.log("Decoded: ", decoded);
    if (!decoded) {
      return res.status(401).send({ messsage: "Authentication failed!" });
    }
    const user = await User.findOne({ _id: decoded.userId }).select("-passwordHash")

    if (!user) {
      return res.status(401).send({ messsage: "User not found" });
    }

    if (user.role === "student") {
      await user.populate("studentProfile");
    } else if (user.role === "staff") {
      await user.populate("staffProfile");
    }

    req.user = user;
    next();
  } catch (err) {
    printErrorLog("Auth Middleware", "protectedRoute", err);

    return res.status(500).send({ messsage: "Internal server error!", error: err });
  }
};

export const verifytokenOfSignupStaffInviteLink = async (req, res) => {
  try {
    // 1. Extract token from query (?token=...) or fallback to body
    const token = req.query?.token || req.body?.token;
    if (!token) {
      return send_error(res, 401, "Invalid session or missing invite token", "Fail");
    }

    // 2. Validate password & confirmPassword
    const { password, confirmPassword } = req.body;
    if (!password || !confirmPassword) {
      return send_error(res, 400, "Password and confirm password are required", "Fail");
    }

    if (password !== confirmPassword) {
      return send_error(res, 400, "Passwords don't match", "Fail");
    }

    // Enforce password strength rules (1 letter, 1 number, 1 special char, min 4 chars)
    // const passwordRegex = /^(?=.*[A-Za-z])(?=.*\d)(?=.*[^A-Za-z\d]).{4,}$/;
    // if (!passwordRegex.test(password)) {
    //   return send_error(
    //     res,
    //     400,
    //     "Password must be at least 4 characters and include a letter, a number, and a special character.",
    //     "Fail"
    //   );
    // }

    // 3. Verify JWT signature & expiration
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET_KEY);
    } catch (jwtErr) {
      return send_error(res, 401, "Fail", "Invite link has expired or is invalid");
    }

    // 4. Find the invited user by ID or email from token payload
    const user = await User.findById(decoded.userId || decoded.id);
    if (!user) {
      return send_error(res, 404, "Fail", "Invited user account not found");
    }

    // Prevent reusing the link if account is already activated
    if (user.passwordHash && user.isActive) {
      return send_error(res, 400, "Fail", "Account is already activated. Please log in.");
    }

    // 5. Hash and save the new password
    user.passwordHash = await hashPassword(password);
    user.isVerified = true;
    await user.save();

    return send_data(res, 200, "Password set successfully! You can now log in.", {
      userId: user._id,
      email: user.email,
    });
  } catch (err) {
    console.error("Error in verifytokenOfSignupStaffInviteLink:", err);
    return send_error(res, 500, "Internal server error", "Fail");
  }
};

export const directSignupByRole = (req, res, next) => {
  const { role } = req.body;

  if (!role) {
    return res.status(400).json({ message: "Role is required to initiate registration." });
  }

  const normalizedRole = role?.trim().toLowerCase();

  // Dynamically update the request path internally based on user role selection
  if (normalizedRole === "student") {
    req.url = "/signup/student";
  } else if (normalizedRole === "staff" || normalizedRole === "admin") {
    req.url = "/signup/staff";
  } else {
    return res.status(400).json({ message: "Invalid role specified. Must be student, staff, or admin." });
  }

  // Pass control to the next matching router match in the stack
  next();
};
