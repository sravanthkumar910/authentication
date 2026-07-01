const crypto = require("crypto");
const User = require("../models/User");
const { sendOTPEmail } = require("../utils/email");
const { generateAccessToken, generateRefreshToken } = require("../utils/jwt");

// ─── Send OTP ──────────────────────────────────────────────────────────────
// POST /api/mfa/send-otp
const sendOTP = async (req, res) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({ success: false, message: "User ID required." });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    // Generate 6-digit OTP
    const otp = crypto.randomInt(100000, 999999).toString();
    const otpExpires = new Date(Date.now() + (process.env.OTP_EXPIRE_MINUTES || 10) * 60 * 1000);

    // Hash OTP before storing
    const hashedOTP = crypto.createHash("sha256").update(otp).digest("hex");

    await User.findByIdAndUpdate(userId, {
      otp: hashedOTP,
      otpExpires,
      otpVerified: false,
    });

    // Send OTP via email
    const emailResult = await sendOTPEmail(user.email, otp, user.username);

    res.status(200).json({
      success: true,
      message: emailResult.skipped
        ? `OTP generated successfully. Email delivery is disabled in this environment.`
        : `OTP sent to ${user.email.replace(/(.{2})(.*)(@.*)/, "$1***$3")}`,
      devOtp: emailResult.devOtp,
    });
  } catch (error) {
    console.error("Send OTP Error:", error);
    res.status(500).json({ success: false, message: "Failed to send OTP." });
  }
};

// ─── Verify OTP ────────────────────────────────────────────────────────────
// POST /api/mfa/verify-otp
const verifyOTP = async (req, res) => {
  try {
    const { userId, otp } = req.body;

    if (!userId || !otp) {
      return res.status(400).json({ success: false, message: "User ID and OTP are required." });
    }

    const user = await User.findById(userId).select("+otp +otpExpires");
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    if (!user.otp || !user.otpExpires) {
      return res.status(400).json({ success: false, message: "No OTP found. Please request a new one." });
    }

    // Check expiry
    if (user.otpExpires < new Date()) {
      await User.findByIdAndUpdate(userId, { $unset: { otp: 1, otpExpires: 1 } });
      return res.status(400).json({ success: false, message: "OTP has expired. Please request a new one." });
    }

    // Compare hashed OTP
    const hashedInputOTP = crypto.createHash("sha256").update(otp.toString()).digest("hex");
    if (hashedInputOTP !== user.otp) {
      return res.status(400).json({ success: false, message: "Invalid OTP." });
    }

    // Clear OTP and issue tokens
    await User.findByIdAndUpdate(userId, {
      $unset: { otp: 1, otpExpires: 1 },
      otpVerified: true,
      lastLogin: new Date(),
      loginAttempts: 0,
    });

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store refresh token
    await User.findByIdAndUpdate(userId, {
      $push: {
        refreshTokens: {
          token: refreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      },
    });

    const freshUser = await User.findById(userId);

    res.status(200).json({
      success: true,
      message: "MFA verified successfully.",
      accessToken,
      refreshToken,
      user: {
        id: freshUser._id,
        username: freshUser.username,
        email: freshUser.email,
        role: freshUser.role,
        faceRegistered: freshUser.faceRegistered,
        mfaEnabled: freshUser.mfaEnabled,
        passkeys: freshUser.passkeys?.length || 0,
      },
    });
  } catch (error) {
    console.error("Verify OTP Error:", error);
    res.status(500).json({ success: false, message: "OTP verification failed." });
  }
};

// ─── Enable/Disable MFA ────────────────────────────────────────────────────
// POST /api/mfa/toggle
const toggleMFA = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    const newStatus = !user.mfaEnabled;

    await User.findByIdAndUpdate(req.user.id, { mfaEnabled: newStatus });

    res.status(200).json({
      success: true,
      message: `MFA ${newStatus ? "enabled" : "disabled"} successfully.`,
      mfaEnabled: newStatus,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to toggle MFA." });
  }
};

module.exports = { sendOTP, verifyOTP, toggleMFA };
