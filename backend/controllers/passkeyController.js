const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require("@simplewebauthn/server");

const User = require("../models/User");
const { generateAccessToken, generateRefreshToken } = require("../utils/jwt");

const RP_NAME = process.env.RP_NAME || "AuthApp";
const RP_ID = process.env.RP_ID || "localhost";
const ORIGIN = process.env.ORIGIN || "http://localhost:3000";

// ─── Start Passkey Registration ────────────────────────────────────────────
// GET /api/passkeys/register/options
const getRegistrationOptions = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    const options = await generateRegistrationOptions({
      rpName: RP_NAME,
      rpID: RP_ID,
      userID: user._id.toString(),
      userName: user.username,
      userDisplayName: user.username,
      attestationType: "none",
      excludeCredentials: user.passkeys.map((pk) => ({
        id: pk.credentialID,
        type: "public-key",
        transports: pk.transports,
      })),
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
        authenticatorAttachment: "platform", // prefer device biometrics
      },
    });

    // Store challenge temporarily
    await User.findByIdAndUpdate(user._id, { webauthnChallenge: options.challenge });

    res.status(200).json({ success: true, options });
  } catch (error) {
    console.error("Passkey Registration Options Error:", error);
    res.status(500).json({ success: false, message: "Failed to generate registration options." });
  }
};

// ─── Verify Passkey Registration ───────────────────────────────────────────
// POST /api/passkeys/register/verify
const verifyRegistration = async (req, res) => {
  try {
    const { credential, passkeyName } = req.body;
    const user = await User.findById(req.user.id).select("+webauthnChallenge");

    if (!user.webauthnChallenge) {
      return res.status(400).json({ success: false, message: "No registration challenge found." });
    }

    const verification = await verifyRegistrationResponse({
      response: credential,
      expectedChallenge: user.webauthnChallenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return res.status(400).json({ success: false, message: "Passkey registration verification failed." });
    }

    const { credentialID, credentialPublicKey, counter, credentialDeviceType, credentialBackedUp, transports } =
      verification.registrationInfo;

    // Convert Buffer to base64url string for storage
    const credIDBase64 = Buffer.from(credentialID).toString("base64url");
    const credPubKeyBase64 = Buffer.from(credentialPublicKey).toString("base64url");

    const newPasskey = {
      credentialID: credIDBase64,
      credentialPublicKey: credPubKeyBase64,
      counter,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transports: transports || [],
      name: passkeyName || "My Passkey",
    };

    await User.findByIdAndUpdate(req.user.id, {
      $push: { passkeys: newPasskey },
      $unset: { webauthnChallenge: 1 },
    });

    res.status(200).json({
      success: true,
      message: "Passkey registered successfully! You can now log in without a password.",
    });
  } catch (error) {
    console.error("Passkey Registration Verify Error:", error);
    res.status(500).json({ success: false, message: "Passkey registration failed." });
  }
};

// ─── Start Passkey Authentication ──────────────────────────────────────────
// POST /api/passkeys/auth/options  (body: { username })
const getAuthOptions = async (req, res) => {
  try {
    const { username } = req.body;

    let allowCredentials = [];
    let userId = null;

    if (username) {
      const user = await User.findOne({ username });
      if (user && user.passkeys.length > 0) {
        userId = user._id;
        allowCredentials = user.passkeys.map((pk) => ({
          id: pk.credentialID,
          type: "public-key",
          transports: pk.transports,
        }));
      }
    }

    const options = await generateAuthenticationOptions({
      rpID: RP_ID,
      allowCredentials,
      userVerification: "required",
    });

    // Store challenge — if we have userId store on user, else use a temp in-memory store
    if (userId) {
      await User.findByIdAndUpdate(userId, { webauthnChallenge: options.challenge });
    }

    res.status(200).json({ success: true, options, userId: userId?.toString() });
  } catch (error) {
    console.error("Passkey Auth Options Error:", error);
    res.status(500).json({ success: false, message: "Failed to generate authentication options." });
  }
};

// ─── Verify Passkey Authentication ─────────────────────────────────────────
// POST /api/passkeys/auth/verify
const verifyAuth = async (req, res) => {
  try {
    const { credential, userId } = req.body;

    if (!userId) {
      return res.status(400).json({ success: false, message: "User ID is required." });
    }

    const user = await User.findById(userId).select("+webauthnChallenge");
    if (!user || !user.webauthnChallenge) {
      return res.status(400).json({ success: false, message: "No authentication challenge found." });
    }

    // Find the matching passkey
    const credentialIDFromRequest = credential.id;
    const storedPasskey = user.passkeys.find((pk) => pk.credentialID === credentialIDFromRequest);

    if (!storedPasskey) {
      return res.status(400).json({ success: false, message: "Passkey not found for this user." });
    }

    const credPublicKeyBuffer = Buffer.from(storedPasskey.credentialPublicKey, "base64url");

    const verification = await verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: user.webauthnChallenge,
      expectedOrigin: ORIGIN,
      expectedRPID: RP_ID,
      authenticator: {
        credentialID: storedPasskey.credentialID,
        credentialPublicKey: credPublicKeyBuffer,
        counter: storedPasskey.counter,
        transports: storedPasskey.transports,
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      return res.status(401).json({ success: false, message: "Passkey authentication failed." });
    }

    // Update counter
    await User.updateOne(
      { _id: userId, "passkeys.credentialID": credentialIDFromRequest },
      {
        $set: {
          "passkeys.$.counter": verification.authenticationInfo.newCounter,
          webauthnChallenge: null,
          lastLogin: new Date(),
          loginAttempts: 0,
        },
      }
    );

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken(user);

    await User.findByIdAndUpdate(userId, {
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
      message: "Passkey authentication successful!",
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
        faceRegistered: user.faceRegistered,
        mfaEnabled: user.mfaEnabled,
        passkeys: user.passkeys.length,
      },
    });
  } catch (error) {
    console.error("Passkey Auth Verify Error:", error);
    res.status(500).json({ success: false, message: "Passkey verification failed." });
  }
};

// ─── List Passkeys ──────────────────────────────────────────────────────────
// GET /api/passkeys
const listPasskeys = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    const passkeys = user.passkeys.map((pk) => ({
      id: pk._id,
      credentialID: pk.credentialID,
      name: pk.name,
      deviceType: pk.deviceType,
      backedUp: pk.backedUp,
      createdAt: pk.createdAt,
    }));
    res.status(200).json({ success: true, passkeys });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to list passkeys." });
  }
};

// ─── Remove Passkey ─────────────────────────────────────────────────────────
// DELETE /api/passkeys/:credentialId
const removePasskey = async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.user.id, {
      $pull: { passkeys: { _id: req.params.credentialId } },
    });
    res.status(200).json({ success: true, message: "Passkey removed." });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to remove passkey." });
  }
};

module.exports = {
  getRegistrationOptions,
  verifyRegistration,
  getAuthOptions,
  verifyAuth,
  listPasskeys,
  removePasskey,
};
