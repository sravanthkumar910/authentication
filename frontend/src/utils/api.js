import axios from "axios";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5001/api";

const API = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

// ── Request Interceptor: attach access token ────────────────────────────────
API.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("accessToken");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response Interceptor: auto-refresh on 401 ──────────────────────────────
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) prom.reject(error);
    else prom.resolve(token);
  });
  failedQueue = [];
};

API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      error.response?.data?.code === "TOKEN_EXPIRED" &&
      !originalRequest._retry
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return API(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = localStorage.getItem("refreshToken");
      if (!refreshToken) {
        localStorage.clear();
        window.location.href = "/login";
        return Promise.reject(error);
      }

      try {
        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken });
        localStorage.setItem("accessToken", data.accessToken);
        localStorage.setItem("refreshToken", data.refreshToken);
        processQueue(null, data.accessToken);
        originalRequest.headers.Authorization = `Bearer ${data.accessToken}`;
        return API(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        localStorage.clear();
        window.location.href = "/login";
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// ── Auth API ────────────────────────────────────────────────────────────────
export const authAPI = {
  register: (data) => API.post("/auth/register", data),
  login: (data) => API.post("/auth/login", data),
  logout: (refreshToken) => API.post("/auth/logout", { refreshToken }),
  getMe: () => API.get("/auth/me"),
  refresh: (refreshToken) => API.post("/auth/refresh", { refreshToken }),
};

// ── MFA API ─────────────────────────────────────────────────────────────────
export const mfaAPI = {
  sendOTP: (userId) => API.post("/mfa/send-otp", { userId }),
  verifyOTP: (userId, otp) => API.post("/mfa/verify-otp", { userId, otp }),
  toggleMFA: () => API.post("/mfa/toggle"),
};

// ── Face API ─────────────────────────────────────────────────────────────────
export const faceAPI = {
  registerFace: (embedding) => API.post("/face/register", { embedding }),
  faceLogin: (embedding, livenessData) => API.post("/face/login", { embedding, livenessData }),
  removeFace: () => API.delete("/face/remove"),
  getStatus: () => API.get("/face/status"),
};

// ── Passkey API ───────────────────────────────────────────────────────────────
export const passkeyAPI = {
  getRegisterOptions: () => API.get("/passkeys/register/options"),
  verifyRegistration: (credential, passkeyName) =>
    API.post("/passkeys/register/verify", { credential, passkeyName }),
  getAuthOptions: (username) => API.post("/passkeys/auth/options", { username }),
  verifyAuth: (credential, userId) => API.post("/passkeys/auth/verify", { credential, userId }),
  list: () => API.get("/passkeys"),
  remove: (credentialId) => API.delete(`/passkeys/${credentialId}`),
};

export default API;
