import React, {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

export const PatronContext = createContext();

const withoutPinFields = (patronData) => {
  if (
    !patronData ||
    typeof patronData !== "object" ||
    Array.isArray(patronData)
  ) {
    return null;
  }

  return Object.fromEntries(
    Object.entries(patronData).filter(
      ([key]) =>
        ![
          "pin",
          "confirm_pin",
          "pin_hash",
          "security_pin",
          "security_pin_hash",
        ].includes(key.toLowerCase())
    )
  );
};

export const PatronProvider = ({ children }) => {
  const [patronToken, setPatronToken] = useState(null);
  const [patronId, setPatronId] = useState(null);
  const [patron, setPatron] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const token = localStorage.getItem("patron_token");
      const id = localStorage.getItem("patron_id");

      let savedPatron = null;

      try {
        const rawPatron = localStorage.getItem("patron");

        savedPatron = withoutPinFields(
          rawPatron ? JSON.parse(rawPatron) : null
        );
      } catch {
        localStorage.removeItem("patron");
      }

      if (savedPatron) {
        localStorage.setItem(
          "patron",
          JSON.stringify(savedPatron)
        );
      }

      if (token) {
        setPatronToken(token);
        setPatronId(savedPatron?.id ?? id);
        setPatron(savedPatron);
      }
    } catch {
      // Login can still work in memory when storage is unavailable.
    } finally {
      setLoaded(true);
    }
  }, []);

  const patronLogin = (token, patronData) => {
    const safePatron = withoutPinFields(patronData);

    if (
      typeof token !== "string" ||
      !token ||
      !safePatron?.id
    ) {
      throw new Error("Invalid patron login response.");
    }

    try {
      localStorage.setItem("patron_token", token);
      localStorage.setItem(
        "patron_id",
        String(safePatron.id)
      );
      localStorage.setItem(
        "patron",
        JSON.stringify(safePatron)
      );

      // Retained for compatibility with existing Patron components.
      localStorage.setItem(
        "patron_email",
        safePatron.email || ""
      );
      localStorage.setItem(
        "patron_last_name",
        safePatron.last_name || ""
      );
      localStorage.setItem("patron_logged_in", "true");
    } catch {
      // Continue with the current in-memory session.
    }

    setPatronToken(token);
    setPatronId(safePatron.id);
    setPatron(safePatron);
  };

  const patronLogout = () => {
    const keys = [
      "patron_token",
      "patron_id",
      "patron",
      "patron_email",
      "patron_last_name",
      "patron_logged_in",
    ];

    for (const key of keys) {
      try {
        localStorage.removeItem(key);
      } catch {
        // Always clear the current session, even if storage fails.
      }
    }

    setPatronToken(null);
    setPatronId(null);
    setPatron(null);
  };

  const getPatronAuthHeaders = () => {
    if (!patronToken) return {};

    return {
      Authorization: `Bearer ${patronToken}`,
    };
  };

  const value = {
    patronToken,
    patronId,
    patron,
    patronLogin,
    patronLogout,
    getPatronAuthHeaders,
    isPatron: !!patronToken,
    loaded,
  };

  if (!loaded) return null;

  return (
    <PatronContext.Provider value={value}>
      {children}
    </PatronContext.Provider>
  );
};

export const usePatronAuth = () =>
  useContext(PatronContext);