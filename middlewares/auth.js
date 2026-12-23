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

    // console.log("Token received:", Boolean(token));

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

export const verifyPasswordToken = async (req, res, next) => {
  try {
    
    // Extract token from query (?token=...) or fallback to body
    const token = req.query?.token || req.body?.token;
    if (!token) {
      return send_error(res, 401, "Fail", "Missing invite token",);
    }

    // Verify JWT signature & expiration
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET_KEY);
    } catch (jwtErr) {
      return send_error(res, 401, "Fail", "Invite link has expired or is invalid");
    }
    req.decodedToken = decoded;
    next();
  } catch (err) {
    console.error("Error in verifyPasswordToken:", err);
    return send_error(res, 500, "Internal server error", "Fail");
  }
};

