import { useCallback, useRef, useState } from "react";
import toast from "react-hot-toast";
import { useNavigate } from "react-router-dom";
import Webcam from "react-webcam";
import { useAuth } from "../context/AuthContext";
import { useFaceRecognition } from "../hooks/useFaceRecognition";
import { usePasskey } from "../hooks/usePasskey";
import { faceAPI, mfaAPI, passkeyAPI } from "../utils/api";
import "./Dashboard.css";

// ── MFA Settings Card ─────────────────────────────────────────────────────
const MFACard = ({ user, onUpdate }) => {
  const [loading, setLoading] = useState(false);

  const handleToggle = async () => {
    setLoading(true);
    try {
      const { data } = await mfaAPI.toggleMFA();
      onUpdate({ mfaEnabled: data.mfaEnabled });
      toast.success(data.message);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to toggle MFA");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="settings-card">
      <div className="card-icon mfa-icon">📱</div>
      <div className="card-content">
        <h3>Multi-Factor Authentication</h3>
        <p>Add an extra layer of security with email OTP verification on every login.</p>
        <div className="card-status">
          <span className={`status-badge ${user.mfaEnabled ? "enabled" : "disabled"}`}>
            {user.mfaEnabled ? "✓ Enabled" : "✗ Disabled"}
          </span>
        </div>
      </div>
      <button
        className={`toggle-btn ${user.mfaEnabled ? "toggle-off" : "toggle-on"}`}
        onClick={handleToggle}
        disabled={loading}
      >
        {loading ? <span className="spinner small" /> : user.mfaEnabled ? "Disable" : "Enable"}
      </button>
    </div>
  );
};

// ── Face Recognition Card ─────────────────────────────────────────────────
const FaceCard = ({ user, onUpdate }) => {
  const webcamRef = useRef(null);
  const [showCamera, setShowCamera] = useState(false);
  const [captureState, setCaptureState] = useState("idle");
  const { isModelLoaded, isProcessing, detectFace, blinkCount, resetBlinks } = useFaceRecognition();
  const [loading, setLoading] = useState(false);

  const handleCapture = useCallback(async () => {
    if (!webcamRef.current?.video) return;
    setCaptureState("scanning");
    resetBlinks();
    await new Promise((r) => setTimeout(r, 1500)); // wait for blink

    try {
      const { embedding } = await detectFace(webcamRef.current.video);
      await faceAPI.registerFace(embedding);
      setCaptureState("success");
      onUpdate({ faceRegistered: true });
      toast.success("Face registered successfully! 🎉");
      setTimeout(() => {
        setShowCamera(false);
        setCaptureState("idle");
      }, 1500);
    } catch (err) {
      setCaptureState("error");
      toast.error(err.response?.data?.message || err.message || "Face registration failed");
      setTimeout(() => setCaptureState("idle"), 2000);
    }
  }, [detectFace, onUpdate, resetBlinks]);

  const handleRemove = async () => {
    if (!window.confirm("Remove your registered face data?")) return;
    setLoading(true);
    try {
      await faceAPI.removeFace();
      onUpdate({ faceRegistered: false });
      toast.success("Face data removed.");
    } catch {
      toast.error("Failed to remove face data");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="settings-card">
      <div className="card-icon face-icon">👤</div>
      <div className="card-content">
        <h3>Face Recognition</h3>
        <p>Register your face to sign in instantly using your camera — no typing needed.</p>
        <div className="card-status">
          <span className={`status-badge ${user.faceRegistered ? "enabled" : "disabled"}`}>
            {user.faceRegistered ? "✓ Face Registered" : "✗ Not Registered"}
          </span>
        </div>

        {showCamera && (
          <div className="inline-camera">
            <div className={`webcam-wrapper small ${captureState}`}>
              <Webcam
                ref={webcamRef}
                audio={false}
                width={260}
                height={200}
                videoConstraints={{ facingMode: "user" }}
                className="webcam-feed"
              />
              <div className="face-overlay">
                <div className="face-oval small" />
                {captureState === "scanning" && <div className="scan-line" />}
                {captureState === "success" && <div className="face-success-overlay">✓</div>}
              </div>
            </div>
            <p className="face-hint small">
              {!isModelLoaded ? "⏳ Loading models…" :
               captureState === "scanning" ? "👁 Scanning face…" :
               captureState === "success" ? "✅ Captured!" :
               "Position your face in the oval and click Capture"}
            </p>
            <div className="inline-cam-btns">
              <button
                className="btn-primary small"
                onClick={handleCapture}
                disabled={!isModelLoaded || isProcessing || captureState === "scanning"}
              >
                {captureState === "scanning" ? <><span className="spinner small" /> Scanning…</> : "📸 Capture"}
              </button>
              <button className="btn-ghost small" onClick={() => setShowCamera(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="card-actions">
        {!showCamera && (
          <button
            className="toggle-btn toggle-on"
            onClick={() => setShowCamera(true)}
            disabled={!isModelLoaded}
          >
            {user.faceRegistered ? "Update Face" : "Register Face"}
          </button>
        )}
        {user.faceRegistered && !showCamera && (
          <button className="toggle-btn toggle-off small" onClick={handleRemove} disabled={loading}>
            {loading ? <span className="spinner small" /> : "Remove"}
          </button>
        )}
      </div>
    </div>
  );
};

// ── Passkey Card ──────────────────────────────────────────────────────────
const PasskeyCard = ({ user, onUpdate }) => {
  const [passkeys, setPasskeys] = useState([]);
  const [showPasskeys, setShowPasskeys] = useState(false);
  const [passkeyName, setPasskeyName] = useState("My Passkey");
  const [loadingList, setLoadingList] = useState(false);
  const { registerPasskey, isLoading, isSupported } = usePasskey();

  const fetchPasskeys = async () => {
    setLoadingList(true);
    try {
      const { data } = await passkeyAPI.list();
      setPasskeys(data.passkeys);
    } catch {
      toast.error("Failed to load passkeys");
    } finally {
      setLoadingList(false);
    }
  };

  const handleToggleList = () => {
    if (!showPasskeys) fetchPasskeys();
    setShowPasskeys(!showPasskeys);
  };

  const handleRegister = async () => {
    const result = await registerPasskey(passkeyName || "My Passkey");
    if (result) {
      onUpdate({ passkeys: (user.passkeys || 0) + 1 });
      fetchPasskeys();
    }
  };

  const handleRemove = async (credentialId) => {
    try {
      await passkeyAPI.remove(credentialId);
      toast.success("Passkey removed");
      fetchPasskeys();
      onUpdate({ passkeys: Math.max(0, (user.passkeys || 1) - 1) });
    } catch {
      toast.error("Failed to remove passkey");
    }
  };

  if (!isSupported) {
    return (
      <div className="settings-card disabled-card">
        <div className="card-icon">🔑</div>
        <div className="card-content">
          <h3>Passkeys (WebAuthn)</h3>
          <p className="not-supported">Not supported on this browser. Use Chrome, Safari, or Edge.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="settings-card">
      <div className="card-icon passkey-icon">🔑</div>
      <div className="card-content">
        <h3>Passkeys (WebAuthn)</h3>
        <p>Passwordless login using your device's fingerprint, face ID, or PIN.</p>
        <div className="card-status">
          <span className={`status-badge ${user.passkeys > 0 ? "enabled" : "disabled"}`}>
            {user.passkeys > 0 ? `✓ ${user.passkeys} Passkey${user.passkeys > 1 ? "s" : ""}` : "✗ No Passkeys"}
          </span>
        </div>

        <div className="passkey-register-row">
          <input
            className="auth-input small"
            placeholder="Passkey name (e.g. MacBook)"
            value={passkeyName}
            onChange={(e) => setPasskeyName(e.target.value)}
          />
          <button className="btn-primary small" onClick={handleRegister} disabled={isLoading}>
            {isLoading ? <span className="spinner small" /> : "+ Add Passkey"}
          </button>
        </div>

        <button className="btn-ghost small view-passkeys" onClick={handleToggleList}>
          {showPasskeys ? "▲ Hide passkeys" : "▼ Manage passkeys"}
        </button>

        {showPasskeys && (
          <div className="passkeys-list">
            {loadingList ? (
              <div className="loading-row"><span className="spinner small" /> Loading…</div>
            ) : passkeys.length === 0 ? (
              <p className="no-passkeys">No passkeys registered yet.</p>
            ) : (
              passkeys.map((pk) => (
                <div key={pk.id} className="passkey-item">
                  <div className="passkey-info">
                    <span className="passkey-name">🔑 {pk.name}</span>
                    <span className="passkey-meta">
                      {pk.deviceType} · {new Date(pk.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <button
                    className="passkey-remove"
                    onClick={() => handleRemove(pk.id)}
                    title="Remove passkey"
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// ── Main Dashboard ────────────────────────────────────────────────────────
const Dashboard = () => {
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
    toast.success("Logged out successfully");
  };

  if (!user) return null;

  return (
    <div className="dashboard">
      <header className="dash-header">
        <div className="dash-logo">🔐 AuthApp</div>
        <div className="dash-user">
          <div className="user-avatar">{user.username[0].toUpperCase()}</div>
          <div className="user-info">
            <span className="user-name">{user.username}</span>
            <span className="user-role">{user.role}</span>
          </div>
          <button className="logout-btn" onClick={handleLogout}>Sign Out</button>
        </div>
      </header>

      <main className="dash-main">
        <div className="dash-welcome">
          <h1>Welcome back, {user.username}! 👋</h1>
          <p>Manage your authentication settings and security preferences below.</p>
        </div>

        {/* Stats Row */}
        <div className="stats-row">
          <div className="stat-card">
            <div className="stat-icon">📧</div>
            <div className="stat-info">
              <span className="stat-value">{user.email}</span>
              <span className="stat-label">Email Address</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">🛡️</div>
            <div className="stat-info">
              <span className="stat-value">{[user.mfaEnabled && "MFA", user.faceRegistered && "Face", user.passkeys > 0 && "Passkey"].filter(Boolean).join(", ") || "Password Only"}</span>
              <span className="stat-label">Active Auth Methods</span>
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-icon">👑</div>
            <div className="stat-info">
              <span className="stat-value">{user.role}</span>
              <span className="stat-label">Account Role</span>
            </div>
          </div>
        </div>

        {/* Auth Settings */}
        <div className="settings-section">
          <h2>🔒 Authentication Methods</h2>
          <p className="section-subtitle">Enable multiple methods for stronger security</p>

          <MFACard user={user} onUpdate={updateUser} />
          <FaceCard user={user} onUpdate={updateUser} />
          <PasskeyCard user={user} onUpdate={updateUser} />
        </div>
      </main>
    </div>
  );
};

export default Dashboard;
