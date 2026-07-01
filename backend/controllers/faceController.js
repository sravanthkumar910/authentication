const User = require("../models/User");
const { compareFaceEmbeddings, validateEmbedding } = require("../utils/faceRecognition");
const { generateAccessToken, generateRefreshToken } = require("../utils/jwt");

// ─── Register Face ─────────────────────────────────────────────────────────
// POST /api/face/register
const registerFace = async (req, res) => {
  try {
    const { embedding } = req.body;
    const userId = req.user.id;

    if (!embedding) {
      return res.status(400).json({ success: false, message: "Face embedding is required." });
    }

    if (!validateEmbedding(embedding)) {
      return res.status(400).json({
        success: false,
        message: "Invalid face embedding. Must be a float array with 128+ dimensions.",
      });
    }

    await User.findByIdAndUpdate(userId, {
      faceEmbedding: embedding,
      faceRegistered: true,
    });

    res.status(200).json({
      success: true,
      message: "Face registered successfully! You can now log in using face recognition.",
    });
  } catch (error) {
    console.error("Face Registration Error:", error);
    res.status(500).json({ success: false, message: "Face registration failed." });
  }
};

// ─── Face Login ────────────────────────────────────────────────────────────
// POST /api/face/login
const faceLogin = async (req, res) => {
  try {
    const { embedding, livenessData } = req.body;

    if (!embedding) {
      return res.status(400).json({ success: false, message: "Face embedding is required." });
    }

    if (!validateEmbedding(embedding)) {
      return res.status(400).json({ success: false, message: "Invalid face embedding." });
    }

    // Optional: validate liveness check data from frontend
    if (livenessData) {
      const { blinkDetected, headMovement } = livenessData;
      if (!blinkDetected && !headMovement) {
        return res.status(400).json({
          success: false,
          message: "Liveness check failed. Please blink or move your head.",
        });
      }
    }

    // Get all users with registered faces
    const usersWithFace = await User.find({ faceRegistered: true }).select("+faceEmbedding");

    if (!usersWithFace.length) {
      return res.status(404).json({ success: false, message: "No registered faces found." });
    }

    // Compare incoming embedding against all stored embeddings
    let bestMatch = null;
    let bestSimilarity = 0;

    for (const user of usersWithFace) {
      if (!user.faceEmbedding || user.faceEmbedding.length === 0) continue;

      const result = compareFaceEmbeddings(user.faceEmbedding, embedding, 0.80);

      if (result.isMatch && result.similarity > bestSimilarity) {
        bestSimilarity = result.similarity;
        bestMatch = { user, result };
      }
    }

    if (!bestMatch) {
      return res.status(401).json({
        success: false,
        message: "Face not recognized. Please try again or use another login method.",
      });
    }

    const { user } = bestMatch;

    if (!user.isActive) {
      return res.status(401).json({ success: false, message: "Account is deactivated." });
    }

    // Update last login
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
      message: "Face authentication successful!",
      similarity: bestMatch.result.similarity,
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        faceRegistered: user.faceRegistered,
        mfaEnabled: user.mfaEnabled,
      },
    });
  } catch (error) {
    console.error("Face Login Error:", error);
    res.status(500).json({ success: false, message: "Face authentication failed." });
  }
};

// ─── Remove Face ───────────────────────────────────────────────────────────
// DELETE /api/face/remove
const removeFace = async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user.id, {
      $unset: { faceEmbedding: 1 },
      faceRegistered: false,
    });

    res.status(200).json({ success: true, message: "Face data removed successfully." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to remove face data." });
  }
};

// ─── Check Face Status ─────────────────────────────────────────────────────
// GET /api/face/status
const getFaceStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    res.status(200).json({
      success: true,
      faceRegistered: user.faceRegistered,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to get face status." });
  }
};

module.exports = { registerFace, faceLogin, removeFace, getFaceStatus };
