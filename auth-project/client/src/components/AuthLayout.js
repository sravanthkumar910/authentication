import React from 'react';
import { useNavigate } from 'react-router-dom';

export default function AuthLayout({ title, subtitle, icon, color, glow, tagLabel, tagClass, children }) {
  const navigate = useNavigate();
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <header style={{ padding: '16px 32px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <button onClick={() => navigate('/')} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 13 }}>
          ← Back
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 26, height: 26, background: 'linear-gradient(135deg, var(--accent), var(--adaptive))', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>🛡</div>
          <span style={{ fontSize: 14, fontWeight: 700 }}>AuthSystem</span>
        </div>
      </header>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <div className="fade-in" style={{ width: '100%', maxWidth: 480 }}>
          <div style={{ textAlign: 'center', marginBottom: 32 }}>
            <div style={{ fontSize: 52, marginBottom: 16 }}>{icon}</div>
            <span className={`badge ${tagClass}`} style={{ marginBottom: 12, display: 'inline-flex' }}>{tagLabel}</span>
            <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', color, marginBottom: 8 }}>{title}</h1>
            <p style={{ color: 'var(--text2)', fontSize: 14, lineHeight: 1.7 }}>{subtitle}</p>
          </div>
          <div className="card" style={{ borderColor: 'var(--border2)', boxShadow: `0 0 40px ${glow}` }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
