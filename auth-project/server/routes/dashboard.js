const express = require('express');
const router = express.Router();
const User = require('../models/User');
const AuthEvent = require('../models/AuthEvent');
const { authMiddleware } = require('../middleware/auth');

// GET /api/dashboard/stats - Overall system stats
router.get('/stats', authMiddleware, async (req, res) => {
  try {
    const [totalUsers, totalEvents] = await Promise.all([
      User.countDocuments(),
      AuthEvent.countDocuments(),
    ]);

    const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const last7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [recentLogins, failedLogins, methodBreakdown, dailyLogins] = await Promise.all([
      AuthEvent.countDocuments({ action: 'login', success: true, timestamp: { $gte: last24h } }),
      AuthEvent.countDocuments({ success: false, timestamp: { $gte: last24h } }),
      AuthEvent.aggregate([
        { $match: { action: 'login', success: true, timestamp: { $gte: last7d } } },
        { $group: { _id: '$method', count: { $sum: 1 } } },
      ]),
      AuthEvent.aggregate([
        { $match: { action: 'login', success: true, timestamp: { $gte: last7d } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$timestamp' } },
            count: { $sum: 1 },
          }
        },
        { $sort: { _id: 1 } },
      ]),
    ]);

    const avgRisk = await AuthEvent.aggregate([
      { $match: { riskScore: { $exists: true }, timestamp: { $gte: last7d } } },
      { $group: { _id: null, avg: { $avg: '$riskScore' } } },
    ]);

    res.json({
      totalUsers,
      totalEvents,
      recentLogins,
      failedLogins,
      successRate: totalEvents > 0 ? ((recentLogins / (recentLogins + failedLogins)) * 100).toFixed(1) : 100,
      methodBreakdown: methodBreakdown.reduce((acc, m) => ({ ...acc, [m._id]: m.count }), {}),
      dailyLogins,
      avgRiskScore: avgRisk[0]?.avg?.toFixed(1) || 0,
    });
  } catch (err) {
    console.error('Dashboard stats error:', err);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
});

// GET /api/dashboard/events - Recent auth events
router.get('/events', authMiddleware, async (req, res) => {
  try {
    const { limit = 20, method, success } = req.query;
    const filter = {};
    if (method) filter.method = method;
    if (success !== undefined) filter.success = success === 'true';

    const events = await AuthEvent.find(filter)
      .sort({ timestamp: -1 })
      .limit(parseInt(limit))
      .lean();

    res.json({ events });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// GET /api/dashboard/users - List users
router.get('/users', authMiddleware, async (req, res) => {
  try {
    const users = await User.find({}, {
      email: 1, name: 1, totalLogins: 1, lastLogin: 1, lastLoginMethod: 1,
      securityKeyEnabled: 1, isLocked: 1, createdAt: 1,
      'behaviorProfile.profileBuilt': 1, 'behaviorProfile.samplesCollected': 1,
      'adaptiveProfile.riskScore': 1,
    }).sort({ lastLogin: -1 }).limit(50).lean();

    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/dashboard/profile - Current user profile
router.get('/profile', authMiddleware, async (req, res) => {
  const user = req.user.toObject();
  delete user.securityKeySecret;
  delete user.securityKeyBackupCodes;
  delete user.magicToken;
  res.json({ user });
});

// POST /api/dashboard/logout
router.post('/logout', authMiddleware, async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    req.user.sessions = req.user.sessions.filter(s => s.token !== token);
    await req.user.save();
    res.json({ success: true, message: 'Logged out' });
  } catch (err) {
    res.status(500).json({ error: 'Logout failed' });
  }
});

module.exports = router;
