import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';

export default function SecurityKeyPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState('start'); // start, setup, enable, login
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [setupData, setSetupData] = useState(null);
  const [useBackup, setUseBackup] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const { data } = await axios.post('/api/auth/security-key/register', { email });
      setSetupData(data);
      setStep('setup');
    } catch (err) {
      setError(err.response?.data?.error || 'Registration failed');
    } finally { setLoading(false); }
  };

  const handleEnable = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      await axios.post('/api/auth/security-key/enable', { email, code });
      setStep('login');
      setCode('');
    } catch (err) {
      setError(err.response?.data?.error || 'Enable failed');
    } finally { setLoading(false); }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const payload = useBackup ? { email, backupCode } : { email, code };
      const { data } = await axios.post('/api/auth/security-key/login', payload);
      login(data.token, data.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
    } finally { setLoading(false); }
  };

  return (
    <AuthLayout
      title="Security Keys"
      subtitle="TOTP-based two-factor authentication using your authenticator app."
      icon="🔐"
      color="var(--security)"
      glow="var(--security-glow)"
      tagLabel="High Security"
      tagClass="tag-security"
    >
      {/* Step: Start */}
      {step === 'start' && (
        <form onSubmit={handleRegister}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 20, background: 'var(--bg3)', borderRadius: 8, padding: 4 }}>
            <button type="button" onClick={() => setStep('login')} className="btn" style={{ flex: 1, justifyContent: 'center', background: 'transparent', color: 'var(--text2)', padding: '8px 0', fontSize: 13 }}>
              Sign In
            </button>
            <button type="button" className="btn" style={{ flex: 1, justifyContent: 'center', background: 'var(--bg2)', color: 'var(--text)', padding: '8px 0', fontSize: 13, borderRadius: 6, border: '1px solid var(--border)' }}>
              Setup New
            </button>
          </div>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Email</label>
          <input className="input-field" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required autoFocus style={{ marginBottom: 16 }} />
          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={loading || !email} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--security)' }}>
            {loading ? <><span className="spinner" /> Setting up...</> : '🔐 Setup Security Key'}
          </button>
        </form>
      )}

      {/* Step: Scan QR */}
      {step === 'setup' && setupData && (
        <form onSubmit={handleEnable} className="fade-in">
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4, color: 'var(--security)' }}>Step 1: Scan QR Code</h3>
          <p style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 16 }}>Open Google Authenticator or Authy and scan this code:</p>
          <div style={{ textAlign: 'center', marginBottom: 20 }}>
            <img src={setupData.qrCode} alt="QR Code" style={{ width: 180, height: 180, borderRadius: 8, border: '3px solid var(--border2)', background: 'white', padding: 4 }} />
          </div>
          <div style={{ background: 'var(--bg3)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
            <p style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 6 }}>MANUAL ENTRY KEY:</p>
            <code style={{ fontSize: 12, color: 'var(--security)', fontFamily: 'JetBrains Mono, monospace', letterSpacing: '0.1em', wordBreak: 'break-all' }}>{setupData.secret}</code>
          </div>
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4, color: 'var(--security)' }}>Step 2: Enter Verification Code</h3>
          <input className="input-field" type="text" placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} style={{ marginBottom: 16, fontSize: 24, letterSpacing: '0.3em', textAlign: 'center', fontFamily: 'JetBrains Mono, monospace' }} autoFocus />
          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={loading || code.length !== 6} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--security)', marginBottom: 12 }}>
            {loading ? <><span className="spinner" /> Verifying...</> : '✓ Enable Security Key'}
          </button>
          <div style={{ background: 'rgba(255,214,10,0.08)', border: '1px solid rgba(255,214,10,0.2)', borderRadius: 8, padding: 12 }}>
            <p style={{ fontSize: 12, color: 'var(--behavioral)', fontWeight: 600, marginBottom: 8 }}>💾 Save Your Backup Codes</p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
              {setupData.backupCodes?.map((c, i) => (
                <code key={i} style={{ fontSize: 11, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text2)', background: 'var(--bg3)', padding: '4px 8px', borderRadius: 4 }}>{c}</code>
              ))}
            </div>
          </div>
        </form>
      )}

      {/* Step: Login */}
      {step === 'login' && (
        <form onSubmit={handleLogin} className="fade-in">
          {step === 'login' && <div style={{ background: 'rgba(6,214,160,0.08)', border: '1px solid rgba(6,214,160,0.3)', borderRadius: 8, padding: 12, marginBottom: 20, fontSize: 13, color: 'var(--magic)', textAlign: 'center' }}>✅ Security key enabled! Sign in below.</div>}
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Email</label>
          <input className="input-field" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required style={{ marginBottom: 16 }} />
          {!useBackup ? (
            <>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>6-Digit TOTP Code</label>
              <input className="input-field" type="text" placeholder="000000" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} style={{ marginBottom: 8, fontSize: 24, letterSpacing: '0.3em', textAlign: 'center', fontFamily: 'JetBrains Mono, monospace' }} autoFocus />
            </>
          ) : (
            <>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Backup Code</label>
              <input className="input-field" type="text" placeholder="XXXXXXXX" value={backupCode} onChange={e => setBackupCode(e.target.value.toUpperCase())} required style={{ marginBottom: 8, fontFamily: 'JetBrains Mono, monospace', textAlign: 'center' }} autoFocus />
            </>
          )}
          <button type="button" onClick={() => setUseBackup(!useBackup)} style={{ background: 'none', border: 'none', color: 'var(--text3)', fontSize: 12, marginBottom: 16, cursor: 'pointer' }}>
            {useBackup ? 'Use authenticator app instead' : 'Use backup code instead'}
          </button>
          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={loading || !email || (!code && !backupCode)} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--security)', marginBottom: 12 }}>
            {loading ? <><span className="spinner" /> Authenticating...</> : '🔐 Sign In'}
          </button>
          <button type="button" onClick={() => setStep('start')} className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center' }}>
            ← Setup new key
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
