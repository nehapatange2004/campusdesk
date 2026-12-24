import express from "express"
import Department from "../models/Department.js";
import { send_data, send_error } from "../utils/send_response.js";
import constants from "../config/constants.json" with { type: 'json' };
const router = express.Router();

const designations = constants["designations"]

router.get("/", async (req, res) => {
    try {
        const departments = await Department.find();
        // console.log(departments)
        return send_data(res, 200, { departments, designations }, "Sucess");
    } catch (err) {
        return send_error(res, 500, err, "Internal Server error");
    }

})
export default router;