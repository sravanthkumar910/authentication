const express = require('express');
const router = express.Router();
const speakeasy = require('speakeasy');
const crypto = require('crypto');
const User = require('../models/User');
const AuthEvent = require('../models/AuthEvent');
const { generateToken, authMiddleware } = require('../middleware/auth');

// Helper: Calculate risk score (0-100, higher = riskier)
const calculateRiskScore = (user, req) => {
  let riskScore = 0;
  const flags = [];
  const ip = req.ip || req.connection.remoteAddress;
  const userAgent = req.headers['user-agent'] || '';

  // Unknown device
  const deviceId = crypto.createHash('md5').update(userAgent).digest('hex');
  const knownDevice = user.adaptiveProfile?.knownDevices?.find(d => d.deviceId === deviceId);
  if (!knownDevice) { riskScore += 30; flags.push('Unknown device'); }
  else if (!knownDevice.trusted) { riskScore += 10; flags.push('Untrusted device'); }

  // Unknown IP/location
  const knownIp = user.adaptiveProfile?.knownLocations?.find(l => l.ip === ip);
  if (!knownIp) { riskScore += 25; flags.push('New location/IP'); }
  else if (!knownIp.trusted) { riskScore += 5; flags.push('Known but untrusted location'); }

  // Recent failed attempts
  if (user.failedAttempts >= 3) { riskScore += 20; flags.push('Multiple recent failures'); }
  else if (user.failedAttempts >= 1) { riskScore += 5; flags.push('Recent failed attempt'); }

  // Time-based anomaly (unusual hours: 1am-5am)
  const hour = new Date().getHours();
  if (hour >= 1 && hour <= 5) { riskScore += 15; flags.push('Unusual login hour'); }

  // Account age (new accounts = higher risk)
  const daysSinceCreated = (Date.now() - user.createdAt) / (1000 * 60 * 60 * 24);
  if (daysSinceCreated < 1) { riskScore += 10; flags.push('Very new account'); }

  return { riskScore: Math.min(100, riskScore), flags, deviceId, ip };
};

const getRiskLevel = (score) => {
  if (score < 25) return { level: 'low', label: 'Low Risk', action: 'allow', color: '#22c55e' };
  if (score < 50) return { level: 'medium', label: 'Medium Risk', action: 'challenge', color: '#f59e0b' };
  if (score < 75) return { level: 'high', label: 'High Risk', action: 'mfa_required', color: '#ef4444' };
  return { level: 'critical', label: 'Critical Risk', action: 'block', color: '#7f1d1d' };
};

// POST /api/auth/adaptive/assess - Initial risk assessment
router.post('/assess', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    let user = await User.findOne({ email });
    if (!user) {
      user = new User({ email, name: email.split('@')[0] });
      await user.save();
    }

    const { riskScore, flags, deviceId, ip } = calculateRiskScore(user, req);
    const risk = getRiskLevel(riskScore);

    res.json({
      success: true,
      riskScore,
      riskLevel: risk.level,
      riskLabel: risk.label,
      requiredAction: risk.action,
      flags,
      requiresMFA: riskScore >= 25,
      isBlocked: riskScore >= 75,
      deviceId,
    });
  } catch (err) {
    console.error('Adaptive assess error:', err);
    res.status(500).json({ error: 'Risk assessment failed' });
  }
});

// POST /api/auth/adaptive/setup-mfa - Setup TOTP for adaptive MFA
router.post('/setup-mfa', async (req, res) => {
  try {
    const { email } = req.body;
    let user = await User.findOne({ email });
    if (!user) user = new User({ email, name: email.split('@')[0] });

    if (!user.securityKeySecret) {
      const speakeasyLib = require('speakeasy');
      const QRCode = require('qrcode');
      const secret = speakeasyLib.generateSecret({ name: `AuthSystem Adaptive (${email})`, issuer: 'AuthSystem' });
      user.securityKeySecret = secret.base32;
      await user.save();
      const qrCode = await QRCode.toDataURL(secret.otpauth_url);
      return res.json({ needsSetup: true, secret: secret.base32, qrCode });
    }
    res.json({ needsSetup: false, message: 'MFA already configured' });
  } catch (err) {
    res.status(500).json({ error: 'MFA setup failed' });
  }
});

// POST /api/auth/adaptive/login - Full adaptive login flow
router.post('/login', async (req, res) => {
  try {
    const { email, mfaCode, trustDevice } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    let user = await User.findOne({ email });
    if (!user) {
      user = new User({ email, name: email.split('@')[0] });
      await user.save();
    }

    const { riskScore, flags, deviceId, ip } = calculateRiskScore(user, req);
    const risk = getRiskLevel(riskScore);

    // Block critical risk
    if (risk.action === 'block') {
      await AuthEvent.create({
        userId: user._id, email, method: 'adaptive',
        action: 'block', success: false, ip, riskScore,
        details: { flags, riskLevel: risk.level }
      });
      return res.status(403).json({ error: 'Access blocked due to critical risk level', riskScore, flags });
    }

    // Require MFA for medium/high risk
    if (riskScore >= 25) {
      if (!mfaCode) {
        return res.status(200).json({
          requiresMFA: true,
          riskScore, riskLevel: risk.level, flags,
          message: 'MFA required due to risk level',
          needsMFASetup: !user.securityKeySecret,
        });
      }

      // Verify MFA
      if (!user.securityKeySecret) {
        return res.status(400).json({ error: 'MFA not configured. Please set up MFA first.' });
      }

      const mfaValid = speakeasy.totp.verify({
        secret: user.securityKeySecret,
        encoding: 'base32',
        token: mfaCode,
        window: 2,
      });

      if (!mfaValid) {
        user.failedAttempts += 1;
        await user.save();
        return res.status(401).json({ error: 'Invalid MFA code', attemptsLeft: Math.max(0, 5 - user.failedAttempts) });
      }
    }

    // Authentication successful
    user.failedAttempts = 0;
    user.totalLogins += 1;
    user.lastLogin = new Date();
    user.lastLoginMethod = 'adaptive';

    // Update device trust
    if (!user.adaptiveProfile) user.adaptiveProfile = {};
    if (!user.adaptiveProfile.knownDevices) user.adaptiveProfile.knownDevices = [];
    if (!user.adaptiveProfile.knownLocations) user.adaptiveProfile.knownLocations = [];

    const existingDevice = user.adaptiveProfile.knownDevices.find(d => d.deviceId === deviceId);
    if (existingDevice) {
      existingDevice.lastSeen = new Date();
      if (trustDevice) existingDevice.trusted = true;
    } else {
      user.adaptiveProfile.knownDevices.push({
        deviceId, deviceName: req.headers['user-agent']?.split('(')[0]?.trim() || 'Unknown',
        lastSeen: new Date(), trusted: !!trustDevice
      });
    }

    const existingIp = user.adaptiveProfile.knownLocations.find(l => l.ip === ip);
    if (!existingIp) {
      user.adaptiveProfile.knownLocations.push({ ip, city: 'Unknown', country: 'Unknown', trusted: false });
    }

    user.adaptiveProfile.riskScore = riskScore;
    user.markModified('adaptiveProfile');

    const token = generateToken(user._id, 'adaptive');
    user.sessions.push({ token, device: req.headers['user-agent'], ip, authMethod: 'adaptive' });
    await user.save();

    await AuthEvent.create({
      userId: user._id, email, method: 'adaptive',
      action: 'login', success: true, ip, riskScore,
      details: { flags, riskLevel: risk.level, mfaUsed: riskScore >= 25 }
    });

    res.json({
      success: true, token, riskScore, riskLevel: risk.level, flags,
      user: { id: user._id, email: user.email, name: user.name, role: user.role },
      message: `Authenticated with ${risk.label} profile`,
    });
  } catch (err) {
    console.error('Adaptive login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /api/auth/adaptive/trust-device
router.post('/trust-device', authMiddleware, async (req, res) => {
  try {
    const { deviceId } = req.body;
    const user = req.user;
    const device = user.adaptiveProfile?.knownDevices?.find(d => d.deviceId === deviceId);
    if (device) { device.trusted = true; user.markModified('adaptiveProfile'); await user.save(); }
    res.json({ success: true, message: 'Device trusted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to trust device' });
  }
});

module.exports = router;
