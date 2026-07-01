import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';

const generateDeviceFingerprint = () => {
  const nav = window.navigator;
  const str = `${nav.userAgent}|${nav.language}|${screen.width}x${screen.height}|${nav.hardwareConcurrency}|${Intl.DateTimeFormat().resolvedOptions().timeZone}`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; }
  return Math.abs(hash).toString(16);
};

export default function BehavioralPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [typingText, setTypingText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState('email'); // email, typing, analyzing
  const [metrics, setMetrics] = useState({ wpm: 0, intervals: [], chars: 0 });
  const [profileInfo, setProfileInfo] = useState(null);

  const keystrokeTimes = useRef([]);
  const lastKeyTime = useRef(null);
  const startTime = useRef(null);

  const SAMPLE_TEXT = "The quick brown fox jumps over the lazy dog. Security through behavior analysis.";

  const handleKeyDown = (e) => {
    const now = Date.now();
    if (!startTime.current) startTime.current = now;
    if (lastKeyTime.current) {
      keystrokeTimes.current.push(now - lastKeyTime.current);
    }
    lastKeyTime.current = now;
  };

  const handleTypingChange = (e) => {
    const val = e.target.value;
    setTypingText(val);
    const elapsed = (Date.now() - (startTime.current || Date.now())) / 1000 / 60;
    const wpm = elapsed > 0 ? Math.round((val.length / 5) / elapsed) : 0;
    setMetrics({ wpm, intervals: [...keystrokeTimes.current], chars: val.length });
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    setPhase('typing');
    setError('');
  };

  const handleVerify = async () => {
    if (typingText.length < 20) { setError('Please type at least 20 characters for analysis'); return; }
    setLoading(true); setError('');
    const behaviorData = {
      typingSpeed: metrics.wpm,
      keystrokeIntervals: metrics.intervals.slice(-30),
      deviceFingerprint: generateDeviceFingerprint(),
      loginHour: new Date().getHours(),
      charsTyped: metrics.chars,
    };
    try {
      const { data } = await axios.post('/api/auth/behavioral/verify', { email, behaviorData });
      login(data.token, data.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Behavioral verification failed');
      setLoading(false);
    }
  };

  const progressPct = Math.min(100, (typingText.length / SAMPLE_TEXT.length) * 100);
  const matchCount = typingText.split('').filter((c, i) => c === SAMPLE_TEXT[i]).length;
  const accuracy = typingText.length > 0 ? Math.round((matchCount / typingText.length) * 100) : 100;

  return (
    <AuthLayout
      title="Behavioral Auth"
      subtitle="Your unique typing patterns are your password. Type the sample text to authenticate."
      icon="🧠"
      color="var(--behavioral)"
      glow="var(--behavioral-glow)"
      tagLabel="Advanced"
      tagClass="tag-behavioral"
    >
      {phase === 'email' && (
        <form onSubmit={handleEmailSubmit}>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Email Address</label>
          <input className="input-field" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required autoFocus style={{ marginBottom: 20 }} />
          <div style={{ background: 'var(--bg3)', borderRadius: 10, padding: 16, marginBottom: 20 }}>
            <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 10, fontWeight: 600 }}>What we analyze:</p>
            {['⌨️ Typing speed (WPM)', '⏱ Keystroke timing intervals', '🖥 Device fingerprint', '🕐 Login time patterns'].map(f => (
              <div key={f} style={{ fontSize: 13, color: 'var(--text2)', padding: '4px 0', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 8 }}>{f}</div>
            ))}
          </div>
          <button type="submit" disabled={!email} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--behavioral)', color: 'var(--bg)' }}>
            🧠 Begin Behavioral Analysis
          </button>
        </form>
      )}

      {phase === 'typing' && (
        <div className="fade-in">
          {/* Live metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 20 }}>
            {[
              { label: 'Speed', value: `${metrics.wpm}`, unit: 'WPM', color: 'var(--behavioral)' },
              { label: 'Accuracy', value: `${accuracy}`, unit: '%', color: accuracy > 90 ? 'var(--success)' : 'var(--warning)' },
              { label: 'Progress', value: `${Math.round(progressPct)}`, unit: '%', color: 'var(--adaptive)' },
            ].map(m => (
              <div key={m.label} style={{ background: 'var(--bg3)', borderRadius: 8, padding: '12px 10px', textAlign: 'center' }}>
                <div style={{ fontSize: 20, fontWeight: 800, color: m.color, fontFamily: 'JetBrains Mono, monospace' }}>{m.value}<span style={{ fontSize: 11 }}>{m.unit}</span></div>
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{m.label}</div>
              </div>
            ))}
          </div>

          {/* Progress bar */}
          <div style={{ background: 'var(--bg3)', borderRadius: 4, height: 4, marginBottom: 16, overflow: 'hidden' }}>
            <div style={{ width: `${progressPct}%`, height: '100%', background: 'linear-gradient(90deg, var(--behavioral), var(--adaptive))', transition: 'width 0.1s', borderRadius: 4 }} />
          </div>

          {/* Sample text display */}
          <div style={{ background: 'var(--bg3)', borderRadius: 8, padding: '12px 14px', marginBottom: 12, fontSize: 13, lineHeight: 1.8, fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.02em' }}>
            {SAMPLE_TEXT.split('').map((char, i) => {
              let color = 'var(--text3)';
              if (i < typingText.length) {
                color = typingText[i] === char ? 'var(--success)' : 'var(--error)';
              }
              return <span key={i} style={{ color }}>{char}</span>;
            })}
          </div>

          <textarea
            className="input-field"
            rows={4}
            placeholder="Start typing the text above..."
            value={typingText}
            onChange={handleTypingChange}
            onKeyDown={handleKeyDown}
            autoFocus
            style={{ marginBottom: 16, fontFamily: 'JetBrains Mono, monospace', fontSize: 13, resize: 'none' }}
          />

          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}

          <button onClick={handleVerify} disabled={loading || typingText.length < 20} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--behavioral)', color: 'var(--bg)', marginBottom: 10 }}>
            {loading ? <><span className="spinner" /> Analyzing patterns...</> : `🧠 Analyze & Authenticate (${metrics.intervals.length} keystrokes captured)`}
          </button>
          <p style={{ fontSize: 12, color: 'var(--text3)', textAlign: 'center' }}>First time? A profile will be built from your typing — improves with each login.</p>
        </div>
      )}
    </AuthLayout>
  );
}
