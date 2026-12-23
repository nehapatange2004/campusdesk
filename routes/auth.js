import express from "express";
// import multer from "multer";
import {
    signInUser,
    createStaffAndSendInvite,
    signUpNewStudent,
    //   updateProfilePic,
    signOutUser,
    setPasswordForNewStaffViaInviteLink,
    resetPassword,
    requestResetPasswordLink
} from "../controllers/auth.js";
import { protectedRoute, verifyPasswordToken } from "../middlewares/auth.js";
import { isAdmin } from "../middlewares/rbac.js";
import { send_data } from "../utils/send_response.js";
const router = express.Router();

router.post("/signup/student", signUpNewStudent);
router.post("/signup/staff", protectedRoute, isAdmin, createStaffAndSendInvite);

router.post("/staff/create-password", verifyPasswordToken, setPasswordForNewStaffViaInviteLink);
router.post("/request-reset-password-link", requestResetPasswordLink);
router.post("/reset-password", verifyPasswordToken, resetPassword);

router.post("/signin", signInUser);

router.get("/signout", signOutUser);

// Fetch user detail - helpful when screen freshed
router.get("/me", protectedRoute, async (req, res) => {
    // console.log("USERDETAILS: ", req.user);
    return send_data(res, 200, req.user, "User Details Fetched")
});


// router.get("/updateprofile", protectedRoute, async (req, res) => {
//   const user = await User.findOne({ email: req.user?.email });
//   console.log("After the verification of token! \n", user);
//   // console.log(req)
//   const userDetails = {
//     name: user?.name,
//     profilepic: user?.profilepic,
//     preferences: user?.preferences,
//   };
//   // console.log("USERDETAILS: ", userDetails);
//   res.send(userDetails);
// });

// // const upload = multer({ dest: "/uploading" });
// router.post(
//   "/updateprofile",
//   protectedRoute,
//   updateProfilePic
// );


export default router;