import express, { application, json } from "express";

import authRouter from "./routes/auth.js";
import departmentRouter from "./routes/department.js"
import studentRouter from "./routes/student.js"
import staffRouter from "./routes/staff.js"
import fieldTypeRouter from "./routes/fieldtype.js"
import documentRoutes from "./routes/document.js"
import applicationRouter from "./routes/application.js"
import approvalTaskRoutes from "./routes/approval.js"
import issuanceRouter from "./routes/issuance.js"

import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import { sendEmail } from "./utils/mail.js";
import { hashPassword } from "./utils/auth.js";
import { send_error } from "./utils/send_response.js";
// import { addUser } from "./controllers/auth.js";
import { seedDB } from "./utils/add_departments.js";
// import User from "./models/User.js";
// import { hashPassword } from "./utils/auth.utils.js";
// import messageRoute from "./routes/message.route.js";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { seedFieldTypes } from "./config/seedFieldTypes.js";
dotenv.config();
const app = express();

const allowedOrigins = [
    "http://localhost:5173", // Vite default port in local
    process.env.DOMAIN
];

app.use(cors({
    origin: allowedOrigins,
    credentials: true // Allows cookies and authorization headers to be sent
}));

app.use(express.json());
app.use(cookieParser());

// Trust Vercel's reverse proxy so req.ip gets the real user IP
app.set('trust proxy', 1);

const userRateLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 minute window
    max: 25, // Limit each user/IP to 60 requests per minute
    standardHeaders: true, // satndard header sent so user can track how many are remaining
    legacyHeaders: false,

    keyGenerator: (req) => {
        // check for logged in user otherwise the ip
        if (req.user && req.user._id) {
            return req.user._id.toString();
        }
        return ipKeyGenerator(req.ip);
    },

    handler: (req, res, next, options) => {
        // Adjust the parameter order below if your send_response signature differs
        return send_error(
            res,
            429,
            "Too many requests. Try again in a minute.",
        );
    },
});

//  Apply at the very entry point before all routes
app.use(userRateLimiter);

const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_CONNECTION_STRING;
mongoose
    .connect(`${MONGODB_URI}`)
    .then(() => {
        console.log("Connected to mongo!");
    })
    .catch((err) => console.log("Error: ", err));

app.get('/', async (req, res) => {
    try {
        // const hashedPassword = await hashPassword("admin123");
        // console.log(hashedPassword);
        // // await addUser("admin@campusdesk.com", "admin", hashedPassword);
        // await seedFieldTypes();
        return res.status(200).json({ "message": "Server is up and running!" });
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error")
    }
});

app.use("/api/department", departmentRouter);
app.use("/api/auth", authRouter);
app.use("/api/student", studentRouter);
app.use("/api/staff", staffRouter);
app.use("/api/field-types", fieldTypeRouter);
app.use("/api/document", documentRoutes);
app.use("/api/application", applicationRouter);
app.use("/api/approval-tasks", approvalTaskRoutes);
app.use("/api/issuance", issuanceRouter);


app.listen(PORT, () => {
    console.log(`Server running on ${PORT}  \nFrontend DOMAIN: ${process.env.DOMAIN}`);
});
export default app;
