import React from 'react';
import { useNavigate } from 'react-router-dom';

const methods = [
  {
    id: 'magic-link',
    label: 'Popular',
    title: 'Magic Links',
    icon: '✨',
    color: 'var(--magic)',
    glow: 'var(--magic-glow)',
    border: 'rgba(6,214,160,0.4)',
    tagClass: 'tag-magic',
    path: '/auth/magic-link',
    desc: 'One-click passwordless login sent to your email. No passwords to remember, ever.',
    features: ['Zero passwords', 'Expires in 15 min', 'Single-use token', 'Email verification'],
  },
  {
    id: 'security-key',
    label: 'High Security',
    title: 'Security Keys',
    icon: '🔐',
    color: 'var(--security)',
    glow: 'var(--security-glow)',
    border: 'rgba(247,37,133,0.4)',
    tagClass: 'tag-security',
    path: '/auth/security-key',
    desc: 'TOTP-based two-factor authentication with QR code setup and backup codes.',
    features: ['TOTP / Authenticator', 'QR code setup', 'Backup codes', 'Brute-force lockout'],
  },
  {
    id: 'behavioral',
    label: 'Advanced',
    title: 'Behavioral Auth',
    icon: '🧠',
    color: 'var(--behavioral)',
    glow: 'var(--behavioral-glow)',
    border: 'rgba(255,214,10,0.4)',
    tagClass: 'tag-behavioral',
    path: '/auth/behavioral',
    desc: 'Authenticate silently using your unique typing rhythm, device, and usage patterns.',
    features: ['Typing dynamics', 'Keystroke analysis', 'Device fingerprint', 'Pattern learning'],
  },
  {
    id: 'adaptive',
    label: 'Enterprise',
    title: 'Adaptive Auth',
    icon: '⚡',
    color: 'var(--adaptive)',
    glow: 'var(--adaptive-glow)',
    border: 'rgba(76,201,240,0.4)',
    tagClass: 'tag-adaptive',
    path: '/auth/adaptive',
    desc: 'AI-driven risk scoring adjusts security level based on device, location, and behavior.',
    features: ['Real-time risk scoring', 'Auto MFA trigger', 'Location awareness', 'Device trust'],
  },
];

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
      {/* Header */}
      <header style={{ padding: '20px 40px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 32, background: 'linear-gradient(135deg, var(--accent), var(--adaptive))', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>🛡</div>
          <span style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.02em' }}>AuthSystem</span>
        </div>
        <span style={{ fontSize: 12, color: 'var(--text3)', fontFamily: 'JetBrains Mono, monospace' }}>v1.0.0 · Node.js + React + MongoDB</span>
      </header>

      {/* Hero */}
      <div style={{ textAlign: 'center', padding: '80px 40px 60px' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: 20, padding: '6px 16px', marginBottom: 28, fontSize: 12, color: 'var(--text2)' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--success)', display: 'inline-block' }} />
          All APIs live on localhost:5000 · MongoDB connected
        </div>
        <h1 style={{ fontSize: 'clamp(36px, 5vw, 64px)', fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1.05, marginBottom: 20 }}>
          Four Ways to
          <br />
          <span style={{ background: 'linear-gradient(135deg, var(--accent), var(--adaptive))', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>Prove You're You</span>
        </h1>
        <p style={{ fontSize: 18, color: 'var(--text2)', maxWidth: 520, margin: '0 auto 48px', lineHeight: 1.7 }}>
          A complete authentication system with working APIs. Pick a method to try it live.
        </p>

        {/* Method Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20, maxWidth: 1200, margin: '0 auto', padding: '0 20px' }}>
          {methods.map((m) => (
            <div
              key={m.id}
              onClick={() => navigate(m.path)}
              className="card fade-in"
              style={{
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.25s ease',
                position: 'relative',
                overflow: 'hidden',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.borderColor = m.border;
                e.currentTarget.style.boxShadow = `0 8px 40px ${m.glow}`;
                e.currentTarget.style.transform = 'translateY(-4px)';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.borderColor = 'var(--border)';
                e.currentTarget.style.boxShadow = 'none';
                e.currentTarget.style.transform = 'none';
              }}
            >
              <div style={{ position: 'absolute', top: 0, right: 0, width: 120, height: 120, background: `radial-gradient(circle at 100% 0%, ${m.glow} 0%, transparent 70%)`, pointerEvents: 'none' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                <div style={{ fontSize: 36 }}>{m.icon}</div>
                <span className={`badge ${m.tagClass}`}>{m.label}</span>
              </div>
              <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10, color: m.color }}>{m.title}</h3>
              <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6, marginBottom: 20 }}>{m.desc}</p>
              <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
                {m.features.map(f => (
                  <li key={f} style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: m.color, fontSize: 10 }}>▸</span> {f}
                  </li>
                ))}
              </ul>
              <div style={{ marginTop: 24, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: m.color }}>
                Try it now <span>→</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* API reference */}
      <div style={{ maxWidth: 900, margin: '0 auto 80px', padding: '0 20px' }}>
        <div className="card" style={{ borderColor: 'var(--border2)' }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text2)', marginBottom: 16, letterSpacing: '0.08em', textTransform: 'uppercase' }}>API Endpoints</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: 8 }}>
            {[
              ['POST', '/api/auth/magic-link/request', 'magic'],
              ['POST', '/api/auth/magic-link/verify', 'magic'],
              ['POST', '/api/auth/security-key/register', 'security'],
              ['POST', '/api/auth/security-key/enable', 'security'],
              ['POST', '/api/auth/security-key/login', 'security'],
              ['POST', '/api/auth/behavioral/profile', 'behavioral'],
              ['POST', '/api/auth/behavioral/verify', 'behavioral'],
              ['POST', '/api/auth/adaptive/assess', 'adaptive'],
              ['POST', '/api/auth/adaptive/login', 'adaptive'],
              ['GET',  '/api/dashboard/stats', 'dashboard'],
              ['GET',  '/api/dashboard/events', 'dashboard'],
              ['GET',  '/api/dashboard/users', 'dashboard'],
            ].map(([method, path, type]) => {
              const colors = { magic: 'var(--magic)', security: 'var(--security)', behavioral: 'var(--behavioral)', adaptive: 'var(--adaptive)', dashboard: 'var(--accent)' };
              return (
                <div key={path} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--bg3)', borderRadius: 6, fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}>
                  <span style={{ color: method === 'GET' ? 'var(--success)' : 'var(--warning)', minWidth: 36 }}>{method}</span>
                  <span style={{ color: colors[type] }}>{path}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
