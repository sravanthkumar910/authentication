import { useState, useCallback } from "react";
import {
  startRegistration,
  startAuthentication,
  browserSupportsWebAuthn,
} from "@simplewebauthn/browser";
import { passkeyAPI } from "../utils/api";
import toast from "react-hot-toast";

export const usePasskey = () => {
  const [isLoading, setIsLoading] = useState(false);
  const isSupported = browserSupportsWebAuthn();

  // Register a new passkey (user must be logged in)
  const registerPasskey = useCallback(async (passkeyName = "My Passkey") => {
    if (!isSupported) {
      toast.error("Passkeys are not supported on this device/browser.");
      return null;
    }
    setIsLoading(true);
    try {
      // Step 1: Get options from server
      const { data } = await passkeyAPI.getRegisterOptions();
      // Step 2: Trigger device biometric/platform authenticator
      const credential = await startRegistration(data.options);
      // Step 3: Verify with server
      const { data: result } = await passkeyAPI.verifyRegistration(credential, passkeyName);
      if (result.success) {
        toast.success(result.message);
        return result;
      }
    } catch (err) {
      if (err.name === "NotAllowedError") {
        toast.error("Passkey registration was cancelled.");
      } else {
        toast.error(err.response?.data?.message || "Passkey registration failed.");
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [isSupported]);

  // Authenticate with a passkey (no login required)
  const authenticateWithPasskey = useCallback(async (username) => {
    if (!isSupported) {
      toast.error("Passkeys are not supported on this device/browser.");
      return null;
    }
    setIsLoading(true);
    try {
      // Step 1: Get challenge options from server
      const { data } = await passkeyAPI.getAuthOptions(username);
      const userId = data.userId;
      // Step 2: Trigger device authenticator
      const credential = await startAuthentication(data.options);
      // Step 3: Verify with server
      const { data: result } = await passkeyAPI.verifyAuth(credential, userId);
      return result;
    } catch (err) {
      if (err.name === "NotAllowedError") {
        toast.error("Passkey authentication was cancelled.");
      } else {
        toast.error(err.response?.data?.message || "Passkey authentication failed.");
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [isSupported]);

  return { registerPasskey, authenticateWithPasskey, isLoading, isSupported };
};
