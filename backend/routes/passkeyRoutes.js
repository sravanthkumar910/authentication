const express = require("express");
const router = express.Router();
const {
  getRegistrationOptions,
  verifyRegistration,
  getAuthOptions,
  verifyAuth,
  listPasskeys,
  removePasskey,
} = require("../controllers/passkeyController");
const { protect } = require("../middleware/auth");

// Registration (requires login first)
router.get("/register/options", protect, getRegistrationOptions);
router.post("/register/verify", protect, verifyRegistration);

// Authentication (no auth required - this IS the auth)
router.post("/auth/options", getAuthOptions);
router.post("/auth/verify", verifyAuth);

// Manage passkeys (requires login)
router.get("/", protect, listPasskeys);
router.delete("/:credentialId", protect, removePasskey);

module.exports = router;
