import React, { useState } from 'react';
import axios from 'axios';
import AuthLayout from '../components/AuthLayout';

export default function MagicLinkPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const handleRequest = async (e) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true); setError(''); setResult(null);
    try {
      const { data } = await axios.post('/api/auth/magic-link/request', { email });
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Magic Links"
      subtitle="Enter your email and we'll send a one-click login link. No password needed."
      icon="✨"
      color="var(--magic)"
      glow="var(--magic-glow)"
      tagLabel="Popular"
      tagClass="tag-magic"
    >
      {!result ? (
        <form onSubmit={handleRequest}>
          <div style={{ marginBottom: 16 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Email Address</label>
            <input
              className="input-field"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              autoFocus
            />
          </div>

          {error && (
            <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>
              {error}
            </div>
          )}

          <button type="submit" disabled={loading || !email} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--magic)', fontSize: 15 }}>
            {loading ? <><span className="spinner" /> Sending...</> : '✨ Send Magic Link'}
          </button>

          <div style={{ marginTop: 20, padding: 14, background: 'var(--bg3)', borderRadius: 8, fontSize: 12, color: 'var(--text3)', lineHeight: 1.7 }}>
            <strong style={{ color: 'var(--text2)' }}>How it works:</strong>
            <br />1. Enter your email → 2. Receive secure token → 3. Click link to authenticate
            <br />Token expires in <strong style={{ color: 'var(--magic)' }}>15 minutes</strong> and is single-use.
          </div>
        </form>
      ) : (
        <div className="fade-in">
          <div style={{ textAlign: 'center', marginBottom: 24 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>📬</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--magic)', marginBottom: 8 }}>Magic Link Sent!</h3>
            <p style={{ color: 'var(--text2)', fontSize: 14 }}>Check your inbox at <strong style={{ color: 'var(--text)' }}>{email}</strong></p>
          </div>

          {result.demo && (
            <div style={{ background: 'rgba(6,214,160,0.08)', border: '1px solid rgba(6,214,160,0.3)', borderRadius: 10, padding: 16, marginBottom: 16 }}>
              <p style={{ fontSize: 12, color: 'var(--magic)', fontWeight: 600, marginBottom: 10 }}>🧪 DEMO MODE — Direct link for testing:</p>
              <div style={{ background: 'var(--bg3)', borderRadius: 6, padding: '8px 12px', wordBreak: 'break-all', fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text2)', marginBottom: 10 }}>
                {result.magicUrl}
              </div>
              <a
                href={result.magicUrl}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'var(--magic)', color: 'var(--bg)', padding: '10px 18px', borderRadius: 8, fontSize: 13, fontWeight: 700, textDecoration: 'none' }}
              >
                ✨ Click to Verify Magic Link
              </a>
              {result.previewUrl && (
                <div style={{ marginTop: 10 }}>
                  <a href={result.previewUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--text3)', textDecoration: 'underline' }}>
                    📧 View Ethereal email preview
                  </a>
                </div>
              )}
            </div>
          )}

          <button onClick={() => { setResult(null); setEmail(''); }} className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center' }}>
            ← Send to different email
          </button>
        </div>
      )}
    </AuthLayout>
  );
}
