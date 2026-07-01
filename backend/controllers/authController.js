const User = require("../models/User");
const { generateAccessToken, generateRefreshToken, verifyRefreshToken } = require("../utils/jwt");
const { sendWelcomeEmail } = require("../utils/email");

// ─── Register ──────────────────────────────────────────────────────────────
// POST /api/auth/register
const register = async (req, res) => {
  try {
    const { username, email, password, role } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ success: false, message: "Username, email and password are required." });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ success: false, message: "Invalid email format." });
    }

    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
    }

    // Check existing
    const existingUser = await User.findOne({ $or: [{ email }, { username }] });
    if (existingUser) {
      const field = existingUser.email === email ? "Email" : "Username";
      return res.status(409).json({ success: false, message: `${field} already in use.` });
    }

    const user = await User.create({
      username,
      email,
      password,
      role: role || "user",
    });

    // Send welcome email (non-blocking)
    sendWelcomeEmail(user.email, user.username).catch(console.error);

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    await User.findByIdAndUpdate(user._id, {
      $push: {
        refreshTokens: {
          token: refreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          deviceInfo: req.headers["user-agent"],
        },
      },
    });

    res.status(201).json({
      success: true,
      message: "Registration successful!",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        faceRegistered: user.faceRegistered,
        mfaEnabled: user.mfaEnabled,
        passkeys: 0,
      },
    });
  } catch (error) {
    console.error("Register Error:", error);
    res.status(500).json({ success: false, message: "Registration failed." });
  }
};

// ─── Login ─────────────────────────────────────────────────────────────────
// POST /api/auth/login
const login = async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, message: "Username and password are required." });
    }

    const user = await User.findOne({
      $or: [{ username }, { email: username }],
    }).select("+password");

    if (!user) {
      return res.status(401).json({ success: false, message: "Invalid credentials." });
    }

    if (user.isLocked) {
      return res.status(423).json({
        success: false,
        message: "Account locked due to too many failed attempts. Try again in 2 hours.",
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      await user.incLoginAttempts();
      return res.status(401).json({ success: false, message: "Invalid credentials." });
    }

    // If MFA is enabled, don't issue tokens yet — prompt for OTP
    if (user.mfaEnabled) {
      return res.status(200).json({
        success: true,
        requiresMFA: true,
        userId: user._id,
        message: "Password verified. OTP will be sent to your email.",
      });
    }

    // No MFA — issue tokens directly
    await User.findByIdAndUpdate(user._id, {
      lastLogin: new Date(),
      loginAttempts: 0,
    });

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    await User.findByIdAndUpdate(user._id, {
      $push: {
        refreshTokens: {
          token: refreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          deviceInfo: req.headers["user-agent"],
        },
      },
    });

    res.status(200).json({
      success: true,
      message: "Login successful!",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        faceRegistered: user.faceRegistered,
        mfaEnabled: user.mfaEnabled,
        passkeys: user.passkeys?.length || 0,
      },
    });
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ success: false, message: "Login failed." });
  }
};

// ─── Refresh Token ─────────────────────────────────────────────────────────
// POST /api/auth/refresh
const refreshToken = async (req, res) => {
  try {
    const { refreshToken: token } = req.body;
    if (!token) {
      return res.status(401).json({ success: false, message: "Refresh token required." });
    }

    const decoded = verifyRefreshToken(token);
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ success: false, message: "User not found." });
    }

    // Verify token exists in DB (token rotation security)
    const storedToken = user.refreshTokens.find((rt) => rt.token === token);
    if (!storedToken) {
      return res.status(401).json({ success: false, message: "Invalid refresh token." });
    }

    if (storedToken.expiresAt < new Date()) {
      await User.findByIdAndUpdate(user._id, { $pull: { refreshTokens: { token } } });
      return res.status(401).json({ success: false, message: "Refresh token expired." });
    }

    // Rotate: remove old, issue new
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken(user);

    await User.findByIdAndUpdate(user._id, {
      $pull: { refreshTokens: { token } },
      $push: {
        refreshTokens: {
          token: newRefreshToken,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          deviceInfo: req.headers["user-agent"],
        },
      },
    });

    res.status(200).json({
      success: true,
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    });
  } catch (error) {
    res.status(401).json({ success: false, message: "Invalid refresh token." });
  }
};

// ─── Logout ────────────────────────────────────────────────────────────────
// POST /api/auth/logout
const logout = async (req, res) => {
  try {
    const { refreshToken: token } = req.body;

    if (token) {
      await User.findByIdAndUpdate(req.user.id, {
        $pull: { refreshTokens: { token } },
      });
    }

    res.status(200).json({ success: true, message: "Logged out successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Logout failed." });
  }
};

// ─── Get Profile ───────────────────────────────────────────────────────────
// GET /api/auth/me
const getMe = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    res.status(200).json({
      success: true,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        faceRegistered: user.faceRegistered,
        mfaEnabled: user.mfaEnabled,
        passkeys: user.passkeys?.length || 0,
        lastLogin: user.lastLogin,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to get profile." });
  }
};

module.exports = { register, login, refreshToken, logout, getMe };
