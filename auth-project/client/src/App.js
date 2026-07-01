import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import './index.css';

import LandingPage from './pages/LandingPage';
import MagicLinkPage from './pages/MagicLinkPage';
import SecurityKeyPage from './pages/SecurityKeyPage';
import BehavioralPage from './pages/BehavioralPage';
import AdaptivePage from './pages/AdaptivePage';
import DashboardPage from './pages/DashboardPage';
import MagicVerifyPage from './pages/MagicVerifyPage';

const ProtectedRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', height:'100vh', flexDirection:'column', gap:16 }}>
      <div className="spinner" style={{ width:32, height:32 }} />
      <p style={{ color:'var(--text2)', fontSize:14 }}>Loading...</p>
    </div>
  );
  return user ? children : <Navigate to="/" replace />;
};

const AppRoutes = () => {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to="/dashboard" replace /> : <LandingPage />} />
      <Route path="/auth/magic-link" element={<MagicLinkPage />} />
      <Route path="/auth/magic-link/verify" element={<MagicVerifyPage />} />
      <Route path="/auth/security-key" element={<SecurityKeyPage />} />
      <Route path="/auth/behavioral" element={<BehavioralPage />} />
      <Route path="/auth/adaptive" element={<AdaptivePage />} />
      <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthProvider>
  );
}
