import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const METHOD_META = {
  'magic-link':  { label: 'Magic Link',  color: 'var(--magic)',      icon: '✨', tagClass: 'tag-magic' },
  'security-key':{ label: 'Security Key',color: 'var(--security)',   icon: '🔐', tagClass: 'tag-security' },
  'behavioral':  { label: 'Behavioral',  color: 'var(--behavioral)', icon: '🧠', tagClass: 'tag-behavioral' },
  'adaptive':    { label: 'Adaptive',    color: 'var(--adaptive)',   icon: '⚡', tagClass: 'tag-adaptive' },
};

const StatCard = ({ label, value, sub, color, icon }) => (
  <div className="card" style={{ borderColor: 'var(--border2)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div>
        <p style={{ fontSize: 12, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>{label}</p>
        <p style={{ fontSize: 32, fontWeight: 800, color: color || 'var(--text)', fontFamily: 'JetBrains Mono, monospace', letterSpacing: '-0.03em' }}>{value}</p>
        {sub && <p style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>{sub}</p>}
      </div>
      <span style={{ fontSize: 28 }}>{icon}</span>
    </div>
  </div>
);

const PIE_COLORS = ['#06d6a0', '#f72585', '#ffd60a', '#4cc9f0'];

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [events, setEvents] = useState([]);
  const [users, setUsers] = useState([]);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');

  useEffect(() => { fetchAll(); }, []);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [s, e, u] = await Promise.all([
        axios.get('/api/dashboard/stats'),
        axios.get('/api/dashboard/events?limit=30'),
        axios.get('/api/dashboard/users'),
      ]);
      setStats(s.data);
      setEvents(e.data.events);
      setUsers(u.data.users);
    } catch (err) {
      console.error('Dashboard fetch error', err);
    } finally { setLoading(false); }
  };

  const handleLogout = async () => { await logout(); navigate('/'); };

  const methodPieData = stats ? Object.entries(stats.methodBreakdown || {}).map(([name, value]) => ({
    name: METHOD_META[name]?.label || name, value
  })) : [];

  const filteredEvents = filter ? events.filter(e => e.method === filter) : events;

  if (loading) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 16 }}>
      <div className="spinner" style={{ width: 40, height: 40 }} />
      <p style={{ color: 'var(--text2)' }}>Loading dashboard...</p>
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      {/* Top navbar */}
      <header style={{ background: 'var(--bg2)', borderBottom: '1px solid var(--border)', padding: '0 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60, position: 'sticky', top: 0, zIndex: 100 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 30, height: 30, background: 'linear-gradient(135deg, var(--accent), var(--adaptive))', borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>🛡</div>
          <span style={{ fontSize: 16, fontWeight: 700 }}>AuthSystem</span>
          <span style={{ fontSize: 12, color: 'var(--text3)', padding: '3px 8px', background: 'var(--bg3)', borderRadius: 4 }}>Dashboard</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ textAlign: 'right' }}>
            <p style={{ fontSize: 13, fontWeight: 600 }}>{user?.name || user?.email}</p>
            <p style={{ fontSize: 11, color: 'var(--text3)' }}>
              via {METHOD_META[user?.lastLoginMethod]?.icon} {METHOD_META[user?.lastLoginMethod]?.label || user?.lastLoginMethod || 'unknown'}
            </p>
          </div>
          <button onClick={handleLogout} className="btn btn-ghost" style={{ fontSize: 13, padding: '8px 14px' }}>
            Sign Out
          </button>
        </div>
      </header>

      <div style={{ flex: 1, padding: '32px', maxWidth: 1400, margin: '0 auto', width: '100%' }}>
        {/* Tab nav */}
        <div style={{ display: 'flex', gap: 4, marginBottom: 32, background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 10, padding: 4, width: 'fit-content' }}>
          {[['overview', '📊 Overview'], ['events', '📋 Auth Events'], ['users', '👥 Users']].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              style={{
                padding: '8px 18px', borderRadius: 7, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: 'none',
                background: tab === id ? 'var(--bg3)' : 'transparent',
                color: tab === id ? 'var(--text)' : 'var(--text3)',
                transition: 'all 0.15s',
              }}
            >{label}</button>
          ))}
        </div>

        {/* OVERVIEW TAB */}
        {tab === 'overview' && (
          <div className="fade-in">
            {/* Stats grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 28 }}>
              <StatCard label="Total Users" value={stats?.totalUsers || 0} icon="👥" color="var(--accent2)" sub="registered accounts" />
              <StatCard label="Logins (24h)" value={stats?.recentLogins || 0} icon="🔓" color="var(--success)" sub="successful" />
              <StatCard label="Failed (24h)" value={stats?.failedLogins || 0} icon="⛔" color="var(--error)" sub="blocked attempts" />
              <StatCard label="Success Rate" value={`${stats?.successRate || 100}%`} icon="📈" color="var(--adaptive)" sub="last 24 hours" />
              <StatCard label="Avg Risk Score" value={stats?.avgRiskScore || 0} icon="⚡" color="var(--behavioral)" sub="last 7 days" />
              <StatCard label="Total Events" value={stats?.totalEvents || 0} icon="📋" color="var(--text2)" sub="all time" />
            </div>

            {/* Charts row */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 20, marginBottom: 28 }}>
              {/* Daily logins area chart */}
              <div className="card">
                <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 20, color: 'var(--text2)' }}>Login Activity (Last 7 Days)</h3>
                {stats?.dailyLogins?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={200}>
                    <AreaChart data={stats.dailyLogins}>
                      <defs>
                        <linearGradient id="loginGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6c63ff" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#6c63ff" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis dataKey="_id" tick={{ fill: 'var(--text3)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fill: 'var(--text3)', fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                      <Area type="monotone" dataKey="count" stroke="#6c63ff" strokeWidth={2} fill="url(#loginGrad)" name="Logins" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text3)', fontSize: 14 }}>
                    No login data yet. Try authenticating with each method!
                  </div>
                )}
              </div>

              {/* Method breakdown pie */}
              <div className="card">
                <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 20, color: 'var(--text2)' }}>Auth Methods Used</h3>
                {methodPieData.length > 0 ? (
                  <>
                    <ResponsiveContainer width="100%" height={140}>
                      <PieChart>
                        <Pie data={methodPieData} cx="50%" cy="50%" innerRadius={40} outerRadius={65} paddingAngle={3} dataKey="value">
                          {methodPieData.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                      {methodPieData.map((d, i) => (
                        <div key={d.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ width: 8, height: 8, borderRadius: '50%', background: PIE_COLORS[i % PIE_COLORS.length] }} />
                            <span style={{ color: 'var(--text2)' }}>{d.name}</span>
                          </div>
                          <span style={{ fontWeight: 600 }}>{d.value}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div style={{ height: 160, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text3)', fontSize: 13, textAlign: 'center' }}>
                    No authentication events yet
                  </div>
                )}
              </div>
            </div>

            {/* Method cards */}
            <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text2)', marginBottom: 16, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Authentication Methods</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 16 }}>
              {Object.entries(METHOD_META).map(([key, meta]) => {
                const count = stats?.methodBreakdown?.[key] || 0;
                return (
                  <div key={key} className="card" style={{ cursor: 'pointer', transition: 'all 0.2s' }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor = meta.color; e.currentTarget.style.transform = 'translateY(-2px)'; }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border)'; e.currentTarget.style.transform = 'none'; }}
                    onClick={() => navigate(`/auth/${key}`)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                      <span style={{ fontSize: 28 }}>{meta.icon}</span>
                      <span className={`badge ${meta.tagClass}`}>{count} logins</span>
                    </div>
                    <p style={{ fontSize: 16, fontWeight: 700, color: meta.color, marginBottom: 4 }}>{meta.label}</p>
                    <p style={{ fontSize: 12, color: 'var(--text3)' }}>Click to try →</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* EVENTS TAB */}
        {tab === 'events' && (
          <div className="fade-in">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700 }}>Authentication Events</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                {['', 'magic-link', 'security-key', 'behavioral', 'adaptive'].map(m => (
                  <button key={m} onClick={() => setFilter(m)} className="btn"
                    style={{ padding: '6px 14px', fontSize: 12, background: filter === m ? 'var(--accent)' : 'var(--bg3)', color: filter === m ? 'white' : 'var(--text2)', border: '1px solid var(--border)' }}>
                    {m ? METHOD_META[m]?.icon + ' ' + METHOD_META[m]?.label : 'All'}
                  </button>
                ))}
                <button onClick={fetchAll} className="btn btn-ghost" style={{ fontSize: 12 }}>↻ Refresh</button>
              </div>
            </div>

            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['Method', 'Email', 'Action', 'Status', 'Risk', 'IP', 'Time'].map(h => (
                      <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredEvents.length === 0 ? (
                    <tr><td colSpan={7} style={{ padding: 40, textAlign: 'center', color: 'var(--text3)', fontSize: 14 }}>No events yet. Try authenticating!</td></tr>
                  ) : filteredEvents.map((ev, i) => {
                    const meta = METHOD_META[ev.method] || { label: ev.method, icon: '?', color: 'var(--text2)', tagClass: '' };
                    return (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.15s' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg3)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <td style={{ padding: '12px 16px' }}>
                          <span className={`badge ${meta.tagClass}`}>{meta.icon} {meta.label}</span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--text2)' }}>{ev.email || '—'}</td>
                        <td style={{ padding: '12px 16px', fontSize: 12, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text2)' }}>{ev.action}</td>
                        <td style={{ padding: '12px 16px' }}>
                          <span className={`badge ${ev.success ? 'tag-success' : 'tag-error'}`}>{ev.success ? '✓ OK' : '✗ Fail'}</span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 12 }}>
                          {ev.riskScore != null ? (
                            <span style={{ color: ev.riskScore < 25 ? 'var(--success)' : ev.riskScore < 50 ? 'var(--warning)' : 'var(--error)', fontWeight: 600 }}>
                              {ev.riskScore}
                            </span>
                          ) : '—'}
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 11, color: 'var(--text3)', fontFamily: 'JetBrains Mono, monospace' }}>{ev.ip || '—'}</td>
                        <td style={{ padding: '12px 16px', fontSize: 11, color: 'var(--text3)' }}>{new Date(ev.timestamp).toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* USERS TAB */}
        {tab === 'users' && (
          <div className="fade-in">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700 }}>Registered Users</h2>
              <span style={{ fontSize: 13, color: 'var(--text3)' }}>{users.length} users</span>
            </div>
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)' }}>
                    {['User', 'Last Login', 'Method', 'Logins', '2FA', 'Behavior', 'Risk', 'Status'].map(h => (
                      <th key={h} style={{ padding: '12px 16px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.length === 0 ? (
                    <tr><td colSpan={8} style={{ padding: 40, textAlign: 'center', color: 'var(--text3)', fontSize: 14 }}>No users yet.</td></tr>
                  ) : users.map((u, i) => {
                    const method = METHOD_META[u.lastLoginMethod];
                    return (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)', transition: 'background 0.15s' }}
                        onMouseEnter={e => e.currentTarget.style.background = 'var(--bg3)'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <td style={{ padding: '12px 16px' }}>
                          <div>
                            <p style={{ fontSize: 13, fontWeight: 600 }}>{u.name || u.email?.split('@')[0]}</p>
                            <p style={{ fontSize: 11, color: 'var(--text3)' }}>{u.email}</p>
                          </div>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 11, color: 'var(--text3)' }}>
                          {u.lastLogin ? new Date(u.lastLogin).toLocaleString() : 'Never'}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          {method ? <span className={`badge ${method.tagClass}`}>{method.icon} {method.label}</span> : <span style={{ color: 'var(--text3)', fontSize: 12 }}>—</span>}
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 13, fontWeight: 600 }}>{u.totalLogins || 0}</td>
                        <td style={{ padding: '12px 16px' }}>
                          <span className={`badge ${u.securityKeyEnabled ? 'tag-success' : 'tag-error'}`}>{u.securityKeyEnabled ? '✓' : '✗'}</span>
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text2)' }}>
                          {u.behaviorProfile?.profileBuilt ? `✅ ${u.behaviorProfile.samplesCollected} samples` : `⏳ ${u.behaviorProfile?.samplesCollected || 0}/3`}
                        </td>
                        <td style={{ padding: '12px 16px', fontSize: 12 }}>
                          {u.adaptiveProfile?.riskScore != null ? (
                            <span style={{ color: u.adaptiveProfile.riskScore < 25 ? 'var(--success)' : u.adaptiveProfile.riskScore < 50 ? 'var(--warning)' : 'var(--error)', fontWeight: 600 }}>
                              {u.adaptiveProfile.riskScore}
                            </span>
                          ) : '—'}
                        </td>
                        <td style={{ padding: '12px 16px' }}>
                          <span className={`badge ${u.isLocked ? 'tag-error' : 'tag-success'}`}>{u.isLocked ? '🔒 Locked' : '✓ Active'}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
