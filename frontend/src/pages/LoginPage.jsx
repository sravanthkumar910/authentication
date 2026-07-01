import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Link, useNavigate } from "react-router-dom";
import Webcam from "react-webcam";
import "../components/auth/Auth.css";
import { useAuth } from "../context/AuthContext";
import { useFaceRecognition } from "../hooks/useFaceRecognition";
import { usePasskey } from "../hooks/usePasskey";
import { authAPI, faceAPI, mfaAPI } from "../utils/api";

// ── Tab types ─────────────────────────────────────────────────────────────
const TABS = {
  PASSWORD: "password",
  FACE: "face",
  PASSKEY: "passkey",
};

// ── MFA OTP Step ──────────────────────────────────────────────────────────
const OTPStep = ({ userId, onSuccess }) => {
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [resendTimer, setResendTimer] = useState(60);
  const inputRefs = useRef([]);

  useEffect(() => {
    // Auto-send OTP on mount
    mfaAPI.sendOTP(userId).catch(() => toast.error("Failed to send OTP"));
    const timer = setInterval(() => setResendTimer((t) => (t > 0 ? t - 1 : 0)), 1000);
    return () => clearInterval(timer);
  }, [userId]);

  const handleInput = (index, value) => {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);
    if (value && index < 5) inputRefs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (pasted.length === 6) {
      setOtp(pasted.split(""));
      inputRefs.current[5]?.focus();
    }
  };

  const handleVerify = async () => {
    const code = otp.join("");
    if (code.length !== 6) return toast.error("Enter all 6 digits");
    setLoading(true);
    try {
      const { data } = await mfaAPI.verifyOTP(userId, code);
      if (data.success) onSuccess(data);
    } catch (err) {
      toast.error(err.response?.data?.message || "Invalid OTP");
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendTimer > 0) return;
    try {
      await mfaAPI.sendOTP(userId);
      toast.success("OTP resent!");
      setResendTimer(60);
      setOtp(["", "", "", "", "", ""]);
    } catch {
      toast.error("Failed to resend OTP");
    }
  };

  return (
    <div className="otp-container">
      <div className="otp-icon">📧</div>
      <h2>Verify Your Identity</h2>
      <p className="otp-subtitle">Enter the 6-digit code sent to your email</p>
      <div className="otp-inputs" onPaste={handlePaste}>
        {otp.map((digit, i) => (
          <input
            key={i}
            ref={(el) => (inputRefs.current[i] = el)}
            type="text"
            inputMode="numeric"
            maxLength={1}
            value={digit}
            onChange={(e) => handleInput(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            className={`otp-input ${digit ? "filled" : ""}`}
            autoFocus={i === 0}
          />
        ))}
      </div>
      <button
        className="btn-primary"
        onClick={handleVerify}
        disabled={loading || otp.join("").length !== 6}
      >
        {loading ? <span className="spinner" /> : "Verify OTP"}
      </button>
      <button
        className={`btn-ghost resend-btn ${resendTimer > 0 ? "disabled" : ""}`}
        onClick={handleResend}
        disabled={resendTimer > 0}
      >
        {resendTimer > 0 ? `Resend in ${resendTimer}s` : "Resend OTP"}
      </button>
    </div>
  );
};

// ── Face Login ─────────────────────────────────────────────────────────────
const FaceLoginTab = ({ onSuccess }) => {
  const webcamRef = useRef(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [captureState, setCaptureState] = useState("idle"); // idle | scanning | success | error
  const [blinkPrompt, setBlinkPrompt] = useState(false);
  const { isModelLoaded, isProcessing, detectFace, blinkCount, resetBlinks } = useFaceRecognition();

  const handleScan = useCallback(async () => {
    if (!webcamRef.current?.video) return;
    setCaptureState("scanning");
    setBlinkPrompt(true);
    resetBlinks();

    // Wait for a blink (liveness check)
    await new Promise((r) => setTimeout(r, 2000));

    try {
      const { embedding } = await detectFace(webcamRef.current.video);
      const livenessData = { blinkDetected: blinkCount > 0, headMovement: false };
      const { data } = await faceAPI.faceLogin(embedding, livenessData);
      if (data.success) {
        setCaptureState("success");
        toast.success(`Welcome back, ${data.user.username}! (${data.similarity}% match)`);
        setTimeout(() => onSuccess(data), 800);
      }
    } catch (err) {
      setCaptureState("error");
      toast.error(err.response?.data?.message || err.message || "Face not recognized");
      setTimeout(() => setCaptureState("idle"), 2000);
    }
  }, [detectFace, blinkCount, resetBlinks, onSuccess]);

  return (
    <div className="face-tab">
      <div className={`webcam-wrapper ${captureState}`}>
        {isCameraActive ? (
          <>
            <Webcam
              ref={webcamRef}
              audio={false}
              width={320}
              height={240}
              videoConstraints={{ facingMode: "user" }}
              className="webcam-feed"
            />
            <div className="face-overlay">
              <div className="face-oval" />
              {blinkPrompt && (
                <p className="blink-prompt">
                  {blinkCount === 0 ? "👁 Please blink once" : "✅ Blink detected!"}
                </p>
              )}
              {captureState === "scanning" && (
                <div className="scan-line" />
              )}
            </div>
            {captureState === "success" && (
              <div className="face-success-overlay">✓</div>
            )}
          </>
        ) : (
          <div className="camera-placeholder">
            <span className="camera-icon">👤</span>
            <p>Camera inactive</p>
          </div>
        )}
      </div>

      <div className="face-status">
        {!isModelLoaded && (
          <p className="loading-models">⏳ Loading face detection models…</p>
        )}
        {isModelLoaded && !isCameraActive && (
          <p className="model-ready">✅ Face detection ready</p>
        )}
      </div>

      {!isCameraActive ? (
        <button
          className="btn-primary"
          onClick={() => setIsCameraActive(true)}
          disabled={!isModelLoaded}
        >
          📷 Start Camera
        </button>
      ) : (
        <button
          className="btn-primary"
          onClick={handleScan}
          disabled={isProcessing || captureState === "scanning"}
        >
          {isProcessing || captureState === "scanning" ? (
            <><span className="spinner" /> Scanning…</>
          ) : (
            "🔍 Scan Face"
          )}
        </button>
      )}
      <p className="face-hint">
        Make sure your face is well-lit and centered in the frame
      </p>
    </div>
  );
};

// ── Passkey Login ──────────────────────────────────────────────────────────
const PasskeyLoginTab = ({ onSuccess }) => {
  const [username, setUsername] = useState("");
  const { authenticateWithPasskey, isLoading, isSupported } = usePasskey();

  const handleAuth = async () => {
    const result = await authenticateWithPasskey(username);
    if (result?.success) {
      toast.success(`Welcome back, ${result.user.username}!`);
      onSuccess(result);
    }
  };

  if (!isSupported) {
    return (
      <div className="passkey-unsupported">
        <span>🔑</span>
        <p>Passkeys are not supported on this browser.</p>
        <small>Try Chrome, Safari, or Edge on a modern device.</small>
      </div>
    );
  }

  return (
    <div className="passkey-tab">
      <div className="passkey-icon-large">🔑</div>
      <h3>Sign in with Passkey</h3>
      <p className="passkey-subtitle">
        Use your device's fingerprint, face, or PIN — no password needed.
      </p>
      <input
        className="auth-input"
        placeholder="Username (optional)"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && handleAuth()}
      />
      <button className="btn-primary passkey-btn" onClick={handleAuth} disabled={isLoading}>
        {isLoading ? <span className="spinner" /> : "🔑 Sign in with Passkey"}
      </button>
      <p className="passkey-hint">
        Your passkey uses your device's built-in security — fingerprint or face ID
      </p>
    </div>
  );
};

// ── Main Login Page ────────────────────────────────────────────────────────
const LoginPage = () => {
  const navigate = useNavigate();
  const { loginSuccess } = useAuth();
  const [activeTab, setActiveTab] = useState(TABS.PASSWORD);
  const [form, setForm] = useState({ username: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [mfaState, setMfaState] = useState(null); // { userId }

  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    if (!form.username || !form.password) return toast.error("All fields required");
    setLoading(true);
    try {
      const { data } = await authAPI.login(form);
      if (data.requiresMFA) {
        setMfaState({ userId: data.userId });
      } else if (data.success) {
        loginSuccess(data);
        toast.success("Welcome back!");
        navigate("/dashboard");
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleAuthSuccess = (data) => {
    loginSuccess(data);
    navigate("/dashboard");
  };

  if (mfaState) {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <OTPStep
            userId={mfaState.userId}
            onSuccess={handleAuthSuccess}
          />
          <button className="btn-ghost back-btn" onClick={() => setMfaState(null)}>
            ← Back to login
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <div className="auth-logo">🔐</div>
          <h1>Welcome Back</h1>
          <p>Sign in to your account</p>
        </div>

        {/* Tab Switcher */}
        <div className="auth-tabs">
          <button
            className={`tab-btn ${activeTab === TABS.PASSWORD ? "active" : ""}`}
            onClick={() => setActiveTab(TABS.PASSWORD)}
          >
            🔒 Password
          </button>
          <button
            className={`tab-btn ${activeTab === TABS.FACE ? "active" : ""}`}
            onClick={() => setActiveTab(TABS.FACE)}
          >
            👤 Face ID
          </button>
          <button
            className={`tab-btn ${activeTab === TABS.PASSKEY ? "active" : ""}`}
            onClick={() => setActiveTab(TABS.PASSKEY)}
          >
            🔑 Passkey
          </button>
        </div>

        {/* Password Tab */}
        {activeTab === TABS.PASSWORD && (
          <form className="auth-form" onSubmit={handlePasswordLogin}>
            <div className="input-group">
              <label>Username or Email</label>
              <input
                className="auth-input"
                type="text"
                placeholder="Enter username or email"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                autoComplete="username"
              />
            </div>
            <div className="input-group">
              <label>Password</label>
              <input
                className="auth-input"
                type="password"
                placeholder="Enter your password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                autoComplete="current-password"
              />
            </div>
            <button className="btn-primary" type="submit" disabled={loading}>
              {loading ? <span className="spinner" /> : "Sign In"}
            </button>
          </form>
        )}

        {/* Face Tab */}
        {activeTab === TABS.FACE && <FaceLoginTab onSuccess={handleAuthSuccess} />}

        {/* Passkey Tab */}
        {activeTab === TABS.PASSKEY && <PasskeyLoginTab onSuccess={handleAuthSuccess} />}

        <p className="auth-switch">
          Don't have an account? <Link to="/register">Create one</Link>
        </p>
      </div>
    </div>
  );
};

export default LoginPage;
