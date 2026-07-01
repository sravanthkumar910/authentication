const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true },
  name: { type: String, default: '' },
  avatar: { type: String, default: '' },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },

  // Magic Link
  magicToken: String,
  magicTokenExpiry: Date,
  magicLinkUsed: { type: Boolean, default: false },

  // Security Key (TOTP/2FA)
  securityKeySecret: String,
  securityKeyEnabled: { type: Boolean, default: false },
  securityKeyBackupCodes: [String],

  // Behavioral Auth
  behaviorProfile: {
    typingSpeed: { type: Number, default: 0 },
    mousePatterns: [Object],
    keystrokeIntervals: [Number],
    sessionDurations: [Number],
    loginTimes: [Number],
    deviceFingerprints: [String],
    profileBuilt: { type: Boolean, default: false },
    samplesCollected: { type: Number, default: 0 },
  },

  // Adaptive Auth
  adaptiveProfile: {
    knownDevices: [{ deviceId: String, deviceName: String, lastSeen: Date, trusted: Boolean }],
    knownLocations: [{ ip: String, city: String, country: String, trusted: Boolean }],
    riskScore: { type: Number, default: 0 },
    lastRiskEvent: String,
    requiresMFA: { type: Boolean, default: false },
  },

  // Session
  sessions: [{
    token: String,
    device: String,
    ip: String,
    createdAt: { type: Date, default: Date.now },
    lastActive: { type: Date, default: Date.now },
    authMethod: String,
  }],

  // Stats
  totalLogins: { type: Number, default: 0 },
  lastLogin: Date,
  lastLoginMethod: String,
  failedAttempts: { type: Number, default: 0 },
  isLocked: { type: Boolean, default: false },
  lockUntil: Date,
  isActive: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

userSchema.pre('save', function() {
  this.updatedAt = new Date();
});


module.exports = mongoose.model('User', userSchema);
