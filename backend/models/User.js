const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const UserSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, "Username is required"],
      unique: true,
      trim: true,
      minlength: 3,
      maxlength: 30,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      minlength: 6,
      select: false, // Never return password in queries
    },
    role: {
      type: String,
      enum: ["user", "admin", "counselor"],
      default: "user",
    },
    avatar: {
      type: String,
      default: null,
    },

    // ─── MFA (Multi-Factor Authentication) ─────────────────────────
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, select: false },

    // ─── OTP ────────────────────────────────────────────────────────
    otp: { type: String, select: false },
    otpExpires: { type: Date, select: false },
    otpVerified: { type: Boolean, default: false },

    // ─── Face Recognition ───────────────────────────────────────────
    faceEmbedding: {
      type: [Number],
      select: false,
      default: undefined,
    },
    faceRegistered: { type: Boolean, default: false },

    // ─── WebAuthn / Passkeys ────────────────────────────────────────
    passkeys: [
      {
        credentialID: String,           // base64url encoded
        credentialPublicKey: String,    // base64url encoded
        counter: { type: Number, default: 0 },
        deviceType: String,             // singleDevice | multiDevice
        backedUp: Boolean,
        transports: [String],
        createdAt: { type: Date, default: Date.now },
        name: { type: String, default: "My Passkey" },
      },
    ],
    webauthnChallenge: { type: String, select: false },

    // ─── Refresh Tokens ─────────────────────────────────────────────
    refreshTokens: [
      {
        token: String,
        createdAt: { type: Date, default: Date.now },
        expiresAt: Date,
        deviceInfo: String,
      },
    ],

    // ─── Account Status ─────────────────────────────────────────────
    isActive: { type: Boolean, default: true },
    isEmailVerified: { type: Boolean, default: false },
    loginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    lastLogin: { type: Date },
  },
  { timestamps: true }
);

// ── Hash password before save ───────────────────────────────────────
UserSchema.pre("save", async function (next) {
  if (!this.isModified("password") || !this.password) return next();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// ── Compare passwords ───────────────────────────────────────────────
UserSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

// ── Account lock check ──────────────────────────────────────────────
UserSchema.virtual("isLocked").get(function () {
  return !!(this.lockUntil && this.lockUntil > Date.now());
});

// ── Increment login attempts ────────────────────────────────────────
UserSchema.methods.incLoginAttempts = async function () {
  if (this.lockUntil && this.lockUntil < Date.now()) {
    return this.updateOne({ $set: { loginAttempts: 1 }, $unset: { lockUntil: 1 } });
  }
  const updates = { $inc: { loginAttempts: 1 } };
  if (this.loginAttempts + 1 >= 5 && !this.isLocked) {
    updates.$set = { lockUntil: Date.now() + 2 * 60 * 60 * 1000 }; // 2hr lock
  }
  return this.updateOne(updates);
};

module.exports = mongoose.model("User", UserSchema);
