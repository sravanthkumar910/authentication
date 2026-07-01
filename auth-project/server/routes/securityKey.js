const express = require('express');
const router = express.Router();
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const User = require('../models/User');
const AuthEvent = require('../models/AuthEvent');
const { generateToken, authMiddleware } = require('../middleware/auth');

// POST /api/auth/security-key/register - Step 1: register email & generate TOTP secret
router.post('/register', async (req, res) => {
  try {
    const { email, name } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    let user = await User.findOne({ email });
    if (!user) user = new User({ email, name: name || email.split('@')[0] });

    // Generate TOTP secret
    const secret = speakeasy.generateSecret({ name: `AuthSystem (${email})`, issuer: 'AuthSystem' });
    user.securityKeySecret = secret.base32;

    // Generate backup codes
    const backupCodes = Array.from({ length: 8 }, () => crypto.randomBytes(4).toString('hex').toUpperCase());
    user.securityKeyBackupCodes = await Promise.all(backupCodes.map(code => bcrypt.hash(code, 10)));
    await user.save();

    const qrCodeDataUrl = await QRCode.toDataURL(secret.otpauth_url);

    res.json({
      success: true,
      secret: secret.base32,
      qrCode: qrCodeDataUrl,
      backupCodes,
      message: 'Scan QR code with your authenticator app (Google Authenticator, Authy)'
    });
  } catch (err) {
    console.error('Security key register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /api/auth/security-key/enable - Step 2: verify first TOTP to enable
router.post('/enable', async (req, res) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ error: 'Email and code required' });

    const user = await User.findOne({ email });
    if (!user || !user.securityKeySecret) return res.status(404).json({ error: 'Setup not started. Call /register first.' });

    const verified = speakeasy.totp.verify({
      secret: user.securityKeySecret,
      encoding: 'base32',
      token: code,
      window: 2,
    });

    if (!verified) return res.status(401).json({ error: 'Invalid code. Check your authenticator app.' });

    user.securityKeyEnabled = true;
    await user.save();

    await AuthEvent.create({
      userId: user._id, email, method: 'security-key',
      action: 'enable', success: true, ip: req.ip, userAgent: req.headers['user-agent'],
    });

    res.json({ success: true, message: 'Security key enabled successfully!' });
  } catch (err) {
    res.status(500).json({ error: 'Enable failed' });
  }
});

// POST /api/auth/security-key/login - Login with TOTP code
router.post('/login', async (req, res) => {
  try {
    const { email, code, backupCode } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    const user = await User.findOne({ email });
    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!user.securityKeyEnabled) return res.status(400).json({ error: 'Security key not enabled for this account' });

    // Check lockout
    if (user.isLocked && user.lockUntil > new Date()) {
      return res.status(423).json({ error: `Account locked until ${user.lockUntil.toISOString()}` });
    }

    let verified = false;

    if (code) {
      verified = speakeasy.totp.verify({
        secret: user.securityKeySecret,
        encoding: 'base32',
        token: code,
        window: 2,
      });
    } else if (backupCode) {
      // Check backup codes
      for (let i = 0; i < user.securityKeyBackupCodes.length; i++) {
        const match = await bcrypt.compare(backupCode.toUpperCase().replace(/-/g, ''), user.securityKeyBackupCodes[i]);
        if (match) {
          verified = true;
          user.securityKeyBackupCodes.splice(i, 1); // Remove used backup code
          break;
        }
      }
    }

    if (!verified) {
      user.failedAttempts += 1;
      if (user.failedAttempts >= 5) {
        user.isLocked = true;
        user.lockUntil = new Date(Date.now() + 30 * 60 * 1000); // 30 min lockout
      }
      await user.save();

      await AuthEvent.create({
        userId: user._id, email, method: 'security-key',
        action: 'fail', success: false, ip: req.ip,
        details: { failedAttempts: user.failedAttempts }
      });

      return res.status(401).json({ error: 'Invalid authentication code', attemptsLeft: Math.max(0, 5 - user.failedAttempts) });
    }

    // Success
    user.failedAttempts = 0;
    user.isLocked = false;
    user.lockUntil = null;
    user.totalLogins += 1;
    user.lastLogin = new Date();
    user.lastLoginMethod = 'security-key';
    const token = generateToken(user._id, 'security-key');
    user.sessions.push({ token, device: req.headers['user-agent'], ip: req.ip, authMethod: 'security-key' });
    await user.save();

    await AuthEvent.create({
      userId: user._id, email, method: 'security-key',
      action: 'login', success: true, ip: req.ip,
    });

    res.json({
      success: true, token,
      user: { id: user._id, email: user.email, name: user.name, role: user.role }
    });
  } catch (err) {
    console.error('Security key login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
});

// GET /api/auth/security-key/status
router.get('/status', authMiddleware, (req, res) => {
  res.json({
    enabled: req.user.securityKeyEnabled,
    backupCodesLeft: req.user.securityKeyBackupCodes?.length || 0,
  });
});

module.exports = router;
