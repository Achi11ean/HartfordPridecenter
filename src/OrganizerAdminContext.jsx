import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";

export const ORGANIZER_API = "https://singspacebackend.onrender.com";
const TOKEN_KEY = "organizerToken";
const ID_KEY = "organizerId";
const OrganizerAdminContext = createContext(null);

export function useOrganizerAdmin() {
  const context = useContext(OrganizerAdminContext);
  if (!context) throw new Error("useOrganizerAdmin must be used inside OrganizerAdminProvider.");
  return context;
}
export const useOrganizer = useOrganizerAdmin;

function storedToken() {
  try { return window.localStorage.getItem(TOKEN_KEY) || null; }
  catch { return null; }
}
function expiresAt(token) {
  // Used only for local expiry UX. /organizer/me verifies the JWT on the server.
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=")));
    return typeof claims.exp === "number" ? claims.exp * 1000 : null;
  } catch { return null; }
}

// Organizer account context, NOT the existing site-wide AdminContext.
// Backend permissions remain authoritative; pending approval does not block login.
export function OrganizerAdminProvider({ children, apiBase = ORGANIZER_API }) {
  const [organizer, setOrganizer] = useState(null);
  const [token, setToken] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const tokenRef = useRef(null);
  const requestVersion = useRef(0);
  const controllerRef = useRef(null);
  const mounted = useRef(true);
  const api = apiBase.replace(/\/$/, "");

  const logout = useCallback(() => {
    requestVersion.current += 1;
    controllerRef.current?.abort();
    tokenRef.current = null;
    try {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(ID_KEY);
    } catch { /* In-memory logout still succeeds when storage is unavailable. */ }
    if (mounted.current) {
      setToken(null);
      setOrganizer(null);
      setAuthError("");
      setStorageWarning("");
      setLoadingAuth(false);
    }
  }, []);

  const verifySession = useCallback(async (candidate, expectedId, persist = false) => {
    const version = ++requestVersion.current;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    if (!candidate) {
      tokenRef.current = null;
      setToken(null);
      setOrganizer(null);
      setAuthError("");
      setLoadingAuth(false);
      return null;
    }
    setLoadingAuth(true);
    setAuthError("");
    // Do not render the previous account while a new session is being verified.
    tokenRef.current = null;
    setToken(null);
    setOrganizer(null);
    try {
      const { data } = await axios.get(`${api}/organizer/me`, {
        headers: { Authorization: `Bearer ${candidate}` },
        timeout: 20000,
        signal: controller.signal,
      });
      if (version !== requestVersion.current || !mounted.current) return null;
      const profile = data?.organizer;
      if (!data?.success || !Number.isInteger(profile?.id) || profile.id <= 0 || profile.is_active === false || (expectedId != null && Number(expectedId) !== profile.id)) {
        const error = new Error("Unable to verify this organizer account. Please sign in again.");
        error.invalidOrganizer = true;
        throw error;
      }
      const expiry = expiresAt(candidate);
      if (expiry !== null && expiry <= Date.now()) {
        const error = new Error("Your organizer session expired. Please sign in again.");
        error.invalidOrganizer = true;
        throw error;
      }
      if (persist) {
        try {
          window.localStorage.setItem(TOKEN_KEY, candidate);
          window.localStorage.setItem(ID_KEY, String(profile.id));
          setStorageWarning("");
        } catch {
          // Avoid leaving an older account stored if persistence fails midway.
          try { window.localStorage.removeItem(TOKEN_KEY); window.localStorage.removeItem(ID_KEY); } catch { /* unavailable */ }
          setStorageWarning("You're signed in for this visit, but this browser couldn't save your session.");
        }
      }
      tokenRef.current = candidate;
      setToken(candidate);
      setOrganizer(profile);
      return profile;
    } catch (error) {
      if (version !== requestVersion.current || !mounted.current || controller.signal.aborted) return null;
      if ([401, 403].includes(error.response?.status) || error.invalidOrganizer) {
        logout();
        setAuthError("Your organizer session is unavailable or expired. Please sign in again.");
      } else {
        // Retain stored credentials during outages so Retry can restore them.
        setAuthError("We couldn't verify your organizer session. Check your connection and try again.");
      }
      throw error;
    } finally {
      if (version === requestVersion.current && mounted.current) setLoadingAuth(false);
    }
  }, [api, logout]);

  // Same argument order as the supplied AdminContext: login(id, jwtToken).
  // Returns the server-verified organizer. No passwords are ever stored.
  const login = useCallback(async (id, jwtToken) => {
    if (!Number.isInteger(Number(id)) || Number(id) <= 0 || typeof jwtToken !== "string" || !jwtToken.trim()) {
      throw new Error("The login response was incomplete. Please try again.");
    }
    return verifySession(jwtToken, Number(id), true);
  }, [verifySession]);

  const refreshOrganizer = useCallback(() => verifySession(tokenRef.current || storedToken()), [verifySession]);

  useEffect(() => {
    mounted.current = true;
    verifySession(storedToken()).catch(() => {});
    const onStorage = (event) => {
      if (event.key === TOKEN_KEY || event.key === null) verifySession(storedToken()).catch(() => {});
    };
    window.addEventListener("storage", onStorage);
    return () => {
      mounted.current = false;
      requestVersion.current += 1;
      controllerRef.current?.abort();
      window.removeEventListener("storage", onStorage);
    };
  }, [verifySession]);

  useEffect(() => {
    if (!token) return undefined;
    const expiry = expiresAt(token);
    if (expiry === null) return undefined;
    let timer;
    const check = () => {
      const remaining = expiry - Date.now();
      if (remaining <= 0) {
        logout();
        setAuthError("Your organizer session expired. Please sign in again.");
      } else {
        timer = setTimeout(check, Math.min(remaining, 2147483647));
      }
    };
    check();
    return () => clearTimeout(timer);
  }, [token, logout]);

  const value = useMemo(() => ({
    organizerId: organizer?.id ?? null,
    organizer,
    token,
    authToken: token,
    isAuthenticated: Boolean(token && organizer),
    isApproved: organizer?.is_approved === true,
    loadingAuth,
    authError,
    storageWarning,
    apiBase: api,
    authHeaders: token ? { Authorization: `Bearer ${token}` } : {},
    login,
    logout,
    refreshOrganizer,
  }), [organizer, token, loadingAuth, authError, storageWarning, api, login, logout, refreshOrganizer]);

  return <OrganizerAdminContext.Provider value={value}>{children}</OrganizerAdminContext.Provider>;
}

export const OrganizerProvider = OrganizerAdminProvider;
export default OrganizerAdminProvider;
