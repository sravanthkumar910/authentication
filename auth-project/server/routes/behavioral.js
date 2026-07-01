const express = require('express');
const router = express.Router();
const User = require('../models/User');
const AuthEvent = require('../models/AuthEvent');
const { generateToken, authMiddleware } = require('../middleware/auth');

// Helper: calculate behavioral similarity score (0-100)
const calculateBehaviorScore = (profile, currentBehavior) => {
  if (!profile.profileBuilt || profile.samplesCollected < 3) {
    return { score: 75, reason: 'Building profile', profileBuilt: false };
  }

  let score = 100;
  const reasons = [];

  // Check typing speed deviation
  if (profile.typingSpeed && currentBehavior.typingSpeed) {
    const deviation = Math.abs(profile.typingSpeed - currentBehavior.typingSpeed) / profile.typingSpeed;
    if (deviation > 0.5) { score -= 30; reasons.push('Unusual typing speed'); }
    else if (deviation > 0.3) { score -= 15; reasons.push('Slightly different typing speed'); }
  }

  // Check keystroke interval patterns
  if (profile.keystrokeIntervals?.length > 0 && currentBehavior.keystrokeIntervals?.length > 0) {
    const profileAvg = profile.keystrokeIntervals.reduce((a, b) => a + b, 0) / profile.keystrokeIntervals.length;
    const currentAvg = currentBehavior.keystrokeIntervals.reduce((a, b) => a + b, 0) / currentBehavior.keystrokeIntervals.length;
    const deviation = Math.abs(profileAvg - currentAvg) / profileAvg;
    if (deviation > 0.6) { score -= 25; reasons.push('Keystroke pattern mismatch'); }
    else if (deviation > 0.4) { score -= 10; reasons.push('Minor keystroke variation'); }
  }

  // Device fingerprint check
  if (profile.deviceFingerprints?.length > 0 && currentBehavior.deviceFingerprint) {
    if (!profile.deviceFingerprints.includes(currentBehavior.deviceFingerprint)) {
      score -= 20;
      reasons.push('Unknown device');
    }
  }

  // Login time pattern (hour of day)
  if (profile.loginTimes?.length >= 5 && currentBehavior.loginHour !== undefined) {
    const avgHour = profile.loginTimes.reduce((a, b) => a + b, 0) / profile.loginTimes.length;
    const hourDiff = Math.abs(avgHour - currentBehavior.loginHour);
    if (hourDiff > 8) { score -= 15; reasons.push('Unusual login time'); }
  }

  return { score: Math.max(0, score), reasons, profileBuilt: true };
};

// POST /api/auth/behavioral/profile - Submit behavioral data for profile building
router.post('/profile', async (req, res) => {
  try {
    const { email, behaviorData } = req.body;
    if (!email || !behaviorData) return res.status(400).json({ error: 'Email and behaviorData required' });

    let user = await User.findOne({ email });
    if (!user) user = new User({ email, name: email.split('@')[0] });

    const bp = user.behaviorProfile;

    // Update running averages
    if (behaviorData.typingSpeed) {
      bp.typingSpeed = bp.typingSpeed
        ? (bp.typingSpeed * bp.samplesCollected + behaviorData.typingSpeed) / (bp.samplesCollected + 1)
        : behaviorData.typingSpeed;
    }

    if (behaviorData.keystrokeIntervals?.length > 0) {
      bp.keystrokeIntervals = [...(bp.keystrokeIntervals || []), ...behaviorData.keystrokeIntervals].slice(-50);
    }

    if (behaviorData.deviceFingerprint && !bp.deviceFingerprints.includes(behaviorData.deviceFingerprint)) {
      bp.deviceFingerprints.push(behaviorData.deviceFingerprint);
    }

    bp.loginTimes.push(new Date().getHours());
    if (bp.loginTimes.length > 20) bp.loginTimes.shift();

    bp.samplesCollected += 1;
    if (bp.samplesCollected >= 3) bp.profileBuilt = true;

    user.behaviorProfile = bp;
    await user.save();

    res.json({
      success: true,
      samplesCollected: bp.samplesCollected,
      profileBuilt: bp.profileBuilt,
      message: bp.profileBuilt ? 'Profile established' : `${3 - bp.samplesCollected} more samples needed`
    });
  } catch (err) {
    console.error('Behavioral profile error:', err);
    res.status(500).json({ error: 'Profile update failed' });
  }
});

// POST /api/auth/behavioral/verify - Authenticate using behavioral analysis
router.post('/verify', async (req, res) => {
  try {
    const { email, behaviorData } = req.body;
    if (!email) return res.status(400).json({ error: 'Email required' });

    let user = await User.findOne({ email });
    if (!user) {
      user = new User({ email, name: email.split('@')[0] });
      await user.save();
    }

    const { score, reasons, profileBuilt } = calculateBehaviorScore(user.behaviorProfile, behaviorData || {});
    const THRESHOLD = 50;
    const success = score >= THRESHOLD;

    // Update profile with new data
    if (behaviorData && success) {
      const bp = user.behaviorProfile;
      if (behaviorData.typingSpeed) {
        bp.typingSpeed = bp.typingSpeed
          ? (bp.typingSpeed * bp.samplesCollected + behaviorData.typingSpeed) / (bp.samplesCollected + 1)
          : behaviorData.typingSpeed;
      }
      if (behaviorData.keystrokeIntervals?.length > 0) {
        bp.keystrokeIntervals = [...(bp.keystrokeIntervals || []), ...behaviorData.keystrokeIntervals].slice(-50);
      }
      if (behaviorData.deviceFingerprint && !bp.deviceFingerprints.includes(behaviorData.deviceFingerprint)) {
        bp.deviceFingerprints.push(behaviorData.deviceFingerprint);
      }
      bp.loginTimes.push(new Date().getHours());
      if (bp.loginTimes.length > 20) bp.loginTimes.shift();
      bp.samplesCollected = (bp.samplesCollected || 0) + 1;
      if (bp.samplesCollected >= 3) bp.profileBuilt = true;
      user.behaviorProfile = bp;
    }

    if (success) {
      user.totalLogins += 1;
      user.lastLogin = new Date();
      user.lastLoginMethod = 'behavioral';
      const token = generateToken(user._id, 'behavioral');
      user.sessions.push({ token, device: req.headers['user-agent'], ip: req.ip, authMethod: 'behavioral' });
    }
    await user.save();

    await AuthEvent.create({
      userId: user._id, email, method: 'behavioral',
      action: success ? 'login' : 'fail', success,
      ip: req.ip, userAgent: req.headers['user-agent'],
      riskScore: 100 - score,
      details: { score, reasons, profileBuilt }
    });

    if (!success) {
      return res.status(401).json({ error: 'Behavioral authentication failed', score, reasons, threshold: THRESHOLD });
    }

    const token = generateToken(user._id, 'behavioral');
    res.json({
      success: true, token, score, profileBuilt,
      user: { id: user._id, email: user.email, name: user.name, role: user.role },
      message: profileBuilt ? `Authenticated with ${score}% behavioral confidence` : 'Authenticated (profile building)',
      reasons,
    });
  } catch (err) {
    console.error('Behavioral verify error:', err);
    res.status(500).json({ error: 'Verification failed' });
  }
});

// GET /api/auth/behavioral/profile-status
router.get('/profile-status', authMiddleware, (req, res) => {
  const bp = req.user.behaviorProfile;
  res.json({
    profileBuilt: bp.profileBuilt,
    samplesCollected: bp.samplesCollected,
    typingSpeed: bp.typingSpeed,
    devicesTracked: bp.deviceFingerprints?.length || 0,
  });
});

module.exports = router;
