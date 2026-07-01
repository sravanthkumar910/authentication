const express = require("express");
const router = express.Router();
const { sendOTP, verifyOTP, toggleMFA } = require("../controllers/mfaController");
const { protect } = require("../middleware/auth");
const rateLimit = require("express-rate-limit");

const otpLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 5,
  message: { success: false, message: "Too many OTP requests. Try again in 5 minutes." },
});

router.post("/send-otp", otpLimiter, sendOTP);
router.post("/verify-otp", otpLimiter, verifyOTP);
router.post("/toggle", protect, toggleMFA);

module.exports = router;
