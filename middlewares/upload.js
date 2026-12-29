import multer from "multer";
import { send_error } from "../utils/send_response.js";

// Keep files in RAM (safe for serverless & Cloudinary free tier 10MB limit)
const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = [
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/webp"
];

const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024, // 5 MB max per file (well within Cloudinary free tier 10 MB limit)
        files: 5                   // Max 5 files per application
    },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error("Only PDF, JPG, PNG, and WEBP files are allowed"));
        }
    }
});

// Wrapper middleware so Multer errors return your standard send_error response
export const handleApplicationUploads = (req, res, next) => {
    upload.any()(req, res, (err) => {
        if (err instanceof multer.MulterError) {
            if (err.code === "LIMIT_FILE_SIZE") {
                return send_error(res, 400, null, "File size cannot exceed 5 MB");
            }
            return send_error(res, 400, null, err.message);
        }
        if (err) {
            return send_error(res, 400, null, err.message);
        }
        next();
    });
};
