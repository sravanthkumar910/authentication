const mongoose = require('mongoose');

const authEventSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  email: String,
  method: { type: String, enum: ['magic-link', 'security-key', 'behavioral', 'adaptive'] },
  action: String, // login, logout, verify, fail, request
  success: Boolean,
  ip: String,
  userAgent: String,
  riskScore: Number,
  details: Object,
  timestamp: { type: Date, default: Date.now },
});

module.exports = mongoose.model('AuthEvent', authEventSchema);
