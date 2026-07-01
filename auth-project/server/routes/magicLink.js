const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const User = require('../models/User');
const AuthEvent = require('../models/AuthEvent');
const { generateToken, authMiddleware } = require('../middleware/auth');

// Email transporter (using Ethereal for demo - replace with real SMTP)
const createTransporter = async () => {
  // For production, use real SMTP credentials from .env
  const testAccount = await nodemailer.createTestAccount();
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.ethereal.email',
    port: process.env.SMTP_PORT || 587,
    auth: {
      user: process.env.SMTP_USER || testAccount.user,
      pass: process.env.SMTP_PASS || testAccount.pass,
    },
  });
};

// POST /api/auth/magic-link/request
router.post('/request', async (req, res) => {
  try {
    const { email, name } = req.body || {};
    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email is required' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    let user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      user = new User({ email: normalizedEmail, name: name || normalizedEmail.split('@')[0] });
    }

    // Generate secure token
    const token = crypto.randomBytes(32).toString('hex');
    user.magicToken = token;
    user.magicTokenExpiry = new Date(Date.now() + 15 * 60 * 1000); // 15 mins
    user.magicLinkUsed = false;
    await user.save();

    const magicUrl = `${process.env.CLIENT_URL || 'http://localhost:3000'}/auth/magic-link/verify?token=${token}&email=${encodeURIComponent(normalizedEmail)}`;

    // Log event (never fail the endpoint)
    try {
      await AuthEvent.create({
        userId: user._id,
        email: normalizedEmail,
        method: 'magic-link',
        action: 'request',
        success: true,
        ip: req.ip,
        userAgent: req.headers['user-agent'],
        details: { tokenExpiry: user.magicTokenExpiry }
      });
    } catch (logErr) {
      console.warn('Magic link request: AuthEvent write failed:', logErr?.message || logErr);
    }

    // Email send (never block API on email delivery)
    try {
      const transporter = await createTransporter();
      const info = await transporter.sendMail({
        from: '"AuthSystem" <auth@authsystem.dev>',
        to: normalizedEmail,
        subject: '🔐 Your Magic Login Link',
        html: `
          <div style="font-family:sans-serif;max-width:500px;margin:auto;padding:24px;background:#f9f9f9;border-radius:8px">
            <h2 style="color:#1a1a2e">Magic Login Link</h2>
            <p>Click the button below to sign in. This link expires in <strong>15 minutes</strong>.</p>
            <a href="${magicUrl}" style="display:inline-block;background:#6c63ff;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600">Sign In Securely</a>
            <p style="margin-top:16px;color:#666;font-size:13px">If you didn't request this, ignore this email.</p>
          </div>
        `,
      });
      const previewUrl = nodemailer.getTestMessageUrl(info);
      return res.json({ success: true, message: 'Magic link sent!', previewUrl, magicUrl, demo: true });
    } catch (emailErr) {
      console.warn('Magic link request: email send failed (returning magicUrl):', emailErr?.message || emailErr);
      return res.json({ success: true, message: 'Magic link generated (email unavailable in demo)', magicUrl, demo: true });
    }
  } catch (err) {
    console.error('Magic link request error:', err);
    return res.status(500).json({ error: 'Failed to generate magic link' });
  }
});


// GET /api/auth/magic-link/verify
router.post('/verify', async (req, res) => {
  try {
    const { token, email } = req.body;
    if (!token || !email) return res.status(400).json({ error: 'Token and email required' });

    const user = await User.findOne({ email, magicToken: token });
    if (!user) return res.status(401).json({ error: 'Invalid magic link' });
    if (user.magicLinkUsed) return res.status(401).json({ error: 'Magic link already used' });
    if (new Date() > user.magicTokenExpiry) return res.status(401).json({ error: 'Magic link expired' });

    // Mark as used
    user.magicLinkUsed = true;
    user.magicToken = null;
    user.totalLogins += 1;
    user.lastLogin = new Date();
    user.lastLoginMethod = 'magic-link';
    const jwtToken = generateToken(user._id, 'magic-link');
    user.sessions.push({ token: jwtToken, device: req.headers['user-agent'], ip: req.ip, authMethod: 'magic-link' });
    await user.save();

    await AuthEvent.create({
      userId: user._id, email, method: 'magic-link',
      action: 'login', success: true,
      ip: req.ip, userAgent: req.headers['user-agent'],
    });

    res.json({
      success: true,
      token: jwtToken,
      user: { id: user._id, email: user.email, name: user.name, role: user.role }
    });
  } catch (err) {
    console.error('Magic link verify error:', err);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// GET /api/auth/magic-link/status
router.get('/status', authMiddleware, (req, res) => {
  res.json({ authenticated: true, method: 'magic-link', user: req.user });
});

module.exports = router;
