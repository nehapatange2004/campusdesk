import { send_error } from "../utils/send_response.js";

const authorizeRole = (allowedRole) => (req, res, next) => {
    try {
        if (!req.user) {
            return send_error(res, 401, null, "Unauthorized: Please log in first");
        }

        if (req.user.role !== allowedRole) {
            return send_error(res, 403, null, `Forbidden: Only ${allowedRole} can access`);
        }

        next();
    } catch (err) {
        return send_error(res, 500, err, "Internal Server Error");
    }
};

export const isAdmin = authorizeRole("admin");
export const isStaff = authorizeRole("staff");
export const isStudent = authorizeRole("student");
