import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const PrideAuthContext = createContext(undefined);
const EMPTY = { token: null, user: null, role: null, prideId: null };
const PROFILE_FIELDS = ["id", "pride_id", "username", "name", "email", "image_url", "bio", "other_roles", "is_active", "created_at"];

// This is cached UI state, not proof of authorization. The backend validates
// the bearer token, expiration, active account and center ownership.
function makeSession({ token, role = "admin", user }) {
  if (typeof token !== "string" || !token.trim()) throw new Error("A Pride login token is required.");
  if (!["admin", "staff"].includes(role)) throw new Error("Invalid Pride role.");
  if (!user || typeof user !== "object" || Array.isArray(user)) throw new Error("The server did not return a Pride profile.");
  const prideId = Number(user.pride_id);
  const id = Number(user.id);
  if (!Number.isSafeInteger(prideId) || prideId < 1 || !Number.isSafeInteger(id) || id < 1) throw new Error("The Pride profile is missing its account or center ID.");
  const profile = Object.fromEntries(PROFILE_FIELDS.filter(key => key in user).map(key => [key, user[key]]));
  return { token, role, user: profile, prideId };
}

function readSession() {
  try {
    const token = window.localStorage.getItem("prideToken");
    if (!token) return EMPTY;
    return makeSession({ token, role: window.localStorage.getItem("prideRole"), user: JSON.parse(window.localStorage.getItem("prideUser") || "null") });
  } catch { return EMPTY; }
}

function clearStorage() {
  try { ["prideToken", "prideRole", "prideUser"].forEach(key => window.localStorage.removeItem(key)); } catch { /* In-memory logout remains available. */ }
  try { window.sessionStorage.removeItem("encorbit_pride_admin_token"); } catch { /* Retired dashboard token key. */ }
}

export function PrideAuthProvider({ children }) {
  const [session, setSession] = useState(EMPTY);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const restored = readSession();
    if (!restored.token) clearStorage();
    setSession(restored);
    setLoaded(true);
    const sync = event => {
      if (event.storageArea === window.localStorage && (event.key === "prideToken" || event.key === null)) setSession(readSession());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  const login = useCallback(({ token, role = "admin", user }) => {
    const next = makeSession({ token, role, user });
    try {
      window.localStorage.setItem("prideUser", JSON.stringify(next.user));
      window.localStorage.setItem("prideRole", next.role);
      // Write the token last so other tabs read the completed session.
      window.localStorage.setItem("prideToken", next.token);
    } catch {
      clearStorage(); setSession(EMPTY);
      throw new Error("Your browser could not save the session. Enable site storage and try again.");
    }
    setSession(next);
  }, []);


  
  const logout = useCallback(() => { clearStorage(); setSession(EMPTY); }, []);
  const value = useMemo(() => ({
    ...session,
    authToken: session.token,
    adminId: session.role === "admin" ? session.user?.id ?? null : null,
    loaded,
    isAdmin: session.role === "admin",
    isStaff: session.role === "staff",
    isAuthenticated: !!session.token,
    login,
    logout,
  }), [session, loaded, login, logout]);

  if (!loaded) return null;
  return <PrideAuthContext.Provider value={value}>{children}</PrideAuthContext.Provider>;
}

export function usePrideAuth() {
  const context = useContext(PrideAuthContext);
  if (context === undefined) throw new Error("usePrideAuth must be used inside PrideAuthProvider.");
  return context;
}

export { PrideAuthProvider as AuthProvider, usePrideAuth as useAuth };
