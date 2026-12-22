import { send_error, send_data } from "../utils/send_response.js";

export const isAdmin = (req, res, next) => {
    try {
        if (!req.user || !req.user.role === "admin") return send_error(res, 401, err, "Unauthorized: Only admin can access");
        next();

    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");

    }
}

export const isStaff = (req, res) => {
    try {
        if (!req.user || !req.user.role === "staff") return send_error(res, 401, err, "Unauthorized: Only staff can access");
        next();

    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");

    }
}

export const isStudent = (req, res) => {
    try {
        if (!req.user || !req.user.role === "student") return send_error(res, 401, err, "Unauthorized: Only student can access");
        next();

    } catch (err) {
        
        return send_error(res, 500, err, "Internal Server Error");

    }
}