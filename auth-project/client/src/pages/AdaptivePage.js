import React, { useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthLayout from '../components/AuthLayout';

const RiskMeter = ({ score }) => {
  const color = score < 25 ? 'var(--success)' : score < 50 ? 'var(--warning)' : score < 75 ? 'var(--error)' : '#7f1d1d';
  const label = score < 25 ? 'Low Risk' : score < 50 ? 'Medium Risk' : score < 75 ? 'High Risk' : 'Critical';
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text2)' }}>Risk Score</span>
        <span style={{ fontSize: 13, fontWeight: 700, color }}>{label} ({score}/100)</span>
      </div>
      <div style={{ background: 'var(--bg3)', borderRadius: 6, height: 10, overflow: 'hidden' }}>
        <div style={{ width: `${score}%`, height: '100%', background: color, borderRadius: 6, transition: 'width 0.6s ease' }} />
      </div>
    </div>
  );
};

export default function AdaptivePage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [assessment, setAssessment] = useState(null);
  const [phase, setPhase] = useState('email'); // email, assessed, mfa, mfa-setup
  const [trustDevice, setTrustDevice] = useState(false);
  const [mfaSetup, setMfaSetup] = useState(null);

  const handleAssess = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const { data } = await axios.post('/api/auth/adaptive/assess', { email });
      setAssessment(data);
      setPhase('assessed');
    } catch (err) {
      setError(err.response?.data?.error || 'Assessment failed');
    } finally { setLoading(false); }
  };

  const handleLogin = async (withMfa = false) => {
    setLoading(true); setError('');
    try {
      const payload = { email, trustDevice };
      if (withMfa && mfaCode) payload.mfaCode = mfaCode;

      const { data } = await axios.post('/api/auth/adaptive/login', payload);

      if (data.requiresMFA) {
        if (data.needsMFASetup) {
          // Need to setup MFA first
          const setupRes = await axios.post('/api/auth/adaptive/setup-mfa', { email });
          setMfaSetup(setupRes.data);
          setPhase('mfa-setup');
        } else {
          setPhase('mfa');
        }
        setLoading(false);
        return;
      }

      login(data.token, data.user);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.error || 'Login failed');
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Adaptive Auth"
      subtitle="Risk-based authentication that adapts security requirements to your context in real-time."
      icon="⚡"
      color="var(--adaptive)"
      glow="var(--adaptive-glow)"
      tagLabel="Enterprise"
      tagClass="tag-adaptive"
    >
      {/* Email Phase */}
      {phase === 'email' && (
        <form onSubmit={handleAssess}>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Email Address</label>
          <input className="input-field" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required autoFocus style={{ marginBottom: 20 }} />
          <div style={{ background: 'var(--bg3)', borderRadius: 10, padding: 14, marginBottom: 20, fontSize: 13 }}>
            <p style={{ fontWeight: 600, color: 'var(--adaptive)', marginBottom: 8 }}>⚡ Adaptive Engine checks:</p>
            {['Device recognition', 'IP & location history', 'Time of access', 'Failed login history', 'Account age'].map(item => (
              <div key={item} style={{ color: 'var(--text2)', padding: '3px 0', display: 'flex', gap: 8 }}><span style={{ color: 'var(--adaptive)' }}>→</span>{item}</div>
            ))}
          </div>
          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}
          <button type="submit" disabled={loading || !email} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--adaptive)', color: 'var(--bg)' }}>
            {loading ? <><span className="spinner" /> Assessing risk...</> : '⚡ Run Risk Assessment'}
          </button>
        </form>
      )}

      {/* Risk Assessed */}
      {phase === 'assessed' && assessment && (
        <div className="fade-in">
          <RiskMeter score={assessment.riskScore} />

          {assessment.flags?.length > 0 && (
            <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.2)', borderRadius: 8, padding: 14, marginBottom: 20 }}>
              <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--warning)', marginBottom: 8 }}>🚩 Risk Flags Detected:</p>
              {assessment.flags.map(f => (
                <div key={f} style={{ fontSize: 13, color: 'var(--text2)', padding: '3px 0', display: 'flex', gap: 8 }}><span style={{ color: 'var(--warning)' }}>•</span>{f}</div>
              ))}
            </div>
          )}

          <div style={{ background: 'var(--bg3)', borderRadius: 8, padding: 14, marginBottom: 20, fontSize: 13 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ color: 'var(--text2)' }}>Required Action:</span>
              <span style={{ fontWeight: 700, color: assessment.isBlocked ? 'var(--error)' : assessment.requiresMFA ? 'var(--warning)' : 'var(--success)' }}>
                {assessment.isBlocked ? '🚫 Blocked' : assessment.requiresMFA ? '🔐 MFA Required' : '✅ Direct Access'}
              </span>
            </div>
          </div>

          {!assessment.isBlocked && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <input type="checkbox" id="trust" checked={trustDevice} onChange={e => setTrustDevice(e.target.checked)} style={{ width: 16, height: 16, cursor: 'pointer' }} />
              <label htmlFor="trust" style={{ fontSize: 13, color: 'var(--text2)', cursor: 'pointer' }}>Trust this device for future logins</label>
            </div>
          )}

          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}

          {assessment.isBlocked ? (
            <div style={{ textAlign: 'center', padding: 16, background: 'rgba(239,68,68,0.1)', borderRadius: 8, color: 'var(--error)' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>🚫</div>
              <p style={{ fontWeight: 700, marginBottom: 4 }}>Access Blocked</p>
              <p style={{ fontSize: 13 }}>Risk score too high. Contact support.</p>
            </div>
          ) : (
            <button onClick={() => handleLogin(false)} disabled={loading} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--adaptive)', color: 'var(--bg)' }}>
              {loading ? <><span className="spinner" /> Processing...</> : `⚡ Proceed to Login ${assessment.requiresMFA ? '(MFA step next)' : ''}`}
            </button>
          )}
        </div>
      )}

      {/* MFA Setup */}
      {phase === 'mfa-setup' && mfaSetup && (
        <div className="fade-in">
          <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 8, padding: 12, marginBottom: 20, fontSize: 13, color: 'var(--warning)', textAlign: 'center' }}>
            ⚠️ High risk detected — MFA required. Set it up now.
          </div>
          <p style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 16 }}>Scan this QR code with your authenticator app:</p>
          <div style={{ textAlign: 'center', marginBottom: 16 }}>
            <img src={mfaSetup.qrCode} alt="QR" style={{ width: 160, height: 160, background: 'white', padding: 4, borderRadius: 8 }} />
          </div>
          <input className="input-field" type="text" placeholder="Enter 6-digit code to confirm" value={mfaCode} onChange={e => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} style={{ marginBottom: 16, fontSize: 22, letterSpacing: '0.3em', textAlign: 'center', fontFamily: 'JetBrains Mono, monospace' }} autoFocus />
          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}
          <button onClick={() => handleLogin(true)} disabled={loading || mfaCode.length !== 6} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--adaptive)', color: 'var(--bg)' }}>
            {loading ? <><span className="spinner" /> Verifying MFA...</> : '⚡ Verify & Complete Login'}
          </button>
        </div>
      )}

      {/* MFA Code Entry */}
      {phase === 'mfa' && (
        <div className="fade-in">
          <div style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: 8, padding: 12, marginBottom: 20, textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🔐</div>
            <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--warning)' }}>MFA Required</p>
            <p style={{ fontSize: 13, color: 'var(--text2)' }}>Risk level requires additional verification</p>
          </div>
          <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)', display: 'block', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Authenticator Code</label>
          <input className="input-field" type="text" placeholder="000000" value={mfaCode} onChange={e => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} style={{ marginBottom: 16, fontSize: 24, letterSpacing: '0.3em', textAlign: 'center', fontFamily: 'JetBrains Mono, monospace' }} autoFocus />
          {error && <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: 8, padding: '10px 14px', marginBottom: 16, color: 'var(--error)', fontSize: 13 }}>{error}</div>}
          <button onClick={() => handleLogin(true)} disabled={loading || mfaCode.length !== 6} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 14, background: 'var(--adaptive)', color: 'var(--bg)' }}>
            {loading ? <><span className="spinner" /> Verifying...</> : '⚡ Complete Authentication'}
          </button>
        </div>
      )}
    </AuthLayout>
  );
}
