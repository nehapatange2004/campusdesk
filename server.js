import express, { json } from "express";
import authRouter from "./routes/auth.js";
import departmentRouter from "./routes/department.js"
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
dotenv.config();
const app = express();
app.use(express.json());
app.use(cookieParser());

app.use(cors({
    origin:
        process.env.CLIENT || 'http://localhost:5500', // frontend URL
    credentials: true,                                   // Automatically sets Access-Control-Allow-Credentials
}));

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
        // await addUser("admin@campusdesk.com", "admin", hashedPassword);
        return res.status(200).json({ "message": "Server is up and running!" });
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error")
    }
});

app.use("/api/department", departmentRouter);
app.use("/api/auth", authRouter);

app.listen(PORT, () => {
    console.log(`Server running on ${process.env.DOMAIN}:${PORT}`);
});
export default app;
