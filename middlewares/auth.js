import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import User from "../models/User.js";
import { printErrorLog } from "../utils/error.js";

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
    const user = await User.findOne({ _id: decoded.userId }).select("-passwordHash").populate("profile")

    if (!user) {
      return res.status(401).send({ messsage: "User not found" });
    }
    req.user = user;
    // console.log("The req.user: ", user);

    // console.log(3);
    //   req.user = decoded;
    // console.log(4);
    next();
  } catch (err) {
    printErrorLog("Auth Middleware", "protectedRoute", err);

    return res.status(500).send({ messsage: "Internal server error!", error: err });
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
