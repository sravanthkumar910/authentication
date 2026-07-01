import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';

export default function MagicVerifyPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuth();
  const [status, setStatus] = useState('verifying'); // verifying, success, error
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = params.get('token');
    const email = params.get('email');
    if (!token || !email) { setStatus('error'); setMessage('Invalid magic link'); return; }
    verify(token, email);
  }, []);

  const verify = async (token, email) => {
    try {
      const { data } = await axios.post('/api/auth/magic-link/verify', { token, email });
      login(data.token, data.user);
      setStatus('success');
      setMessage(`Welcome, ${data.user.name || data.user.email}!`);
      setTimeout(() => navigate('/dashboard'), 1500);
    } catch (err) {
      setStatus('error');
      setMessage(err.response?.data?.error || 'Verification failed');
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="card fade-in" style={{ maxWidth: 400, width: '100%', margin: '0 20px', textAlign: 'center', borderColor: status === 'error' ? 'rgba(239,68,68,0.4)' : status === 'success' ? 'rgba(6,214,160,0.4)' : 'var(--border2)' }}>
        {status === 'verifying' && (
          <>
            <div className="spinner" style={{ width: 40, height: 40, margin: '0 auto 16px' }} />
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Verifying Magic Link...</h2>
            <p style={{ color: 'var(--text2)', fontSize: 14 }}>Please wait</p>
          </>
        )}
        {status === 'success' && (
          <>
            <div style={{ fontSize: 48, marginBottom: 16 }}>✅</div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--magic)', marginBottom: 8 }}>{message}</h2>
            <p style={{ color: 'var(--text2)', fontSize: 14 }}>Redirecting to dashboard...</p>
          </>
        )}
        {status === 'error' && (
          <>
            <div style={{ fontSize: 48, marginBottom: 16 }}>❌</div>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--error)', marginBottom: 8 }}>Verification Failed</h2>
            <p style={{ color: 'var(--text2)', fontSize: 14, marginBottom: 20 }}>{message}</p>
            <button onClick={() => navigate('/auth/magic-link')} className="btn btn-primary" style={{ background: 'var(--magic)' }}>
              Try Again
            </button>
          </>
        )}
      </div>
    </div>
  );
}
